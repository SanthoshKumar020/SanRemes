import { randomUUID } from "node:crypto";
import { store } from "./store.mjs";

// Bounded autonomy: this service drafts, checks, queues and measures.
// It never posts, sends or pays. Approval only marks a draft export-ready.

export const BANNED_CLAIMS = [
  /\bAGI\b/i, /fully autonomous/i, /guaranteed/i, /500\+ apps/i,
  /#1\b/, /best in the world/i, /replaces? (your|the) (team|employees)/i,
  /passive income/i, /10x your/i,
];

/** Deterministic claim check. Numbers need a source marker like [src:...]. */
export function claimCheck(text) {
  const flags = [];
  for (const re of BANNED_CLAIMS) if (re.test(text)) flags.push(`banned-claim:${re.source}`);
  const numbers = text.match(/\b\d[\d,]*(\.\d+)?\s*(%|x|users|customers|stars|downloads)\b/gi) ?? [];
  if (numbers.length && !/\[src:/i.test(text)) flags.push(`unsourced-number:${numbers.join(",")}`);
  if (!/ai-generated|made with ai|ai voice/i.test(text)) flags.push("missing-ai-disclosure");
  return flags;
}

const TOPICS = [
  "one person runs a whole company: meet the team in SanRemes",
  "required tools only: skip the rest, start with limited tools",
  "Needs-you blockers: one click back to connect or skip",
  "Team Meeting grid: role tiles, live status, ask the team",
  "safe-apply diffs: approve bot code changes like a PR",
  "322 role templates, honestly labelled as templates",
  "control your company from Telegram: scan, Start, help",
  "connector matrix: Working / Limited / Experimental / Broken",
];

export function templateDraft(dateKey) {
  const topic = TOPICS[[...dateKey].reduce((a, c) => a + c.charCodeAt(0), 0) % TOPICS.length];
  return {
    title: `Reel: ${topic}`,
    body: [
      `HOOK (0-2s): ${topic}.`,
      "DEMO (3-25s): screen-record SanRemes doing exactly this, no mockups.",
      "PAYOFF (26-35s): what changed for the one-person company.",
      "CTA: link in bio. Made with AI voiceover (AI-generated).",
    ].join("\n"),
  };
}

/** Free-tier LLM router. Keys come from env only; absent keys = template. */
export async function llmDraft(prompt, fetchFn = fetch) {
  const providers = [
    process.env.OPENROUTER_API_KEY && {
      name: "openrouter", url: "https://openrouter.ai/api/v1/chat/completions",
      key: process.env.OPENROUTER_API_KEY,
      model: process.env.GROWTH_LLM_MODEL || "meta-llama/llama-3.3-70b-instruct:free",
    },
    process.env.GROQ_API_KEY && {
      name: "groq", url: "https://api.groq.com/openai/v1/chat/completions",
      key: process.env.GROQ_API_KEY,
      model: process.env.GROWTH_LLM_MODEL || "llama-3.3-70b-versatile",
    },
    process.env.GEMINI_API_KEY && {
      name: "gemini",
      url: `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
      gemini: true,
    },
  ].filter(Boolean);
  for (const p of providers) {
    try {
      const res = await fetchFn(p.url, {
        method: "POST",
        headers: { "content-type": "application/json", ...(p.key ? { authorization: `Bearer ${p.key}` } : {}) },
        body: JSON.stringify(p.gemini
          ? { contents: [{ parts: [{ text: prompt }] }] }
          : { model: p.model, messages: [{ role: "user", content: prompt }] }),
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) continue;
      const json = await res.json();
      const text = p.gemini
        ? json.candidates?.[0]?.content?.parts?.[0]?.text
        : json.choices?.[0]?.message?.content;
      if (text) return { text, provider: p.name };
    } catch { /* next provider */ }
  }
  return null;
}

/** Idempotent job: same jobKey never creates a second draft. */
export async function runDailyJob(dateKey, deps = {}) {
  const jobKey = `job:daily:${dateKey}`;
  const existing = await store.get(jobKey);
  if (existing) return { ...existing, idempotent: true };
  const base = templateDraft(dateKey);
  const llm = deps.llm ? await deps.llm(base) : await llmDraft(
    `Write a 30-second reel script (hook, demo, payoff, CTA) about: ${base.title}. ` +
    "Honest claims only, no invented numbers, end with AI-generated disclosure line.");
  const body = llm?.text ?? base.body;
  const draft = {
    id: randomUUID(), kind: "reel-script", title: base.title, body,
    status: "pending", claimFlags: claimCheck(body),
    provider: llm?.provider ?? "template",
    disclosure: "AI-generated voiceover/visuals must be labelled on publish.",
    createdAt: new Date().toISOString(), dateKey,
  };
  await store.push("drafts", draft);
  const result = { jobKey, draftId: draft.id, status: draft.status };
  await store.set(jobKey, result);
  return result;
}

export async function decideDraft(id, action) {
  if (!["approve", "reject"].includes(action)) throw new Error("bad action");
  const drafts = await store.list("drafts");
  const draft = drafts.find((d) => d.id === id);
  if (!draft) return null;
  if (draft.status !== "pending") return { draft, idempotent: true };
  if (action === "approve" && draft.claimFlags.length) {
    return { draft, blocked: "claim-flags", flags: draft.claimFlags };
  }
  draft.status = action === "approve" ? "approved" : "rejected";
  draft.decidedAt = new Date().toISOString();
  await store.set("drafts", drafts);
  return { draft };
}

/** Buffer-ready export of approved drafts. Export only; posting stays human. */
export async function bufferExport() {
  const drafts = (await store.list("drafts")).filter((d) => d.status === "approved");
  return drafts.map((d) => ({
    text: `${d.title}\n\n${d.body}`,
    channels: ["instagram", "youtube-shorts", "linkedin"],
    disclosure: d.disclosure, sourceDraftId: d.id,
  }));
}

export async function ingestMetric(event) {
  const clean = {
    id: randomUUID(), at: new Date().toISOString(),
    type: String(event.type ?? "view").slice(0, 40),
    views: Number(event.views) || 0, clicks: Number(event.clicks) || 0,
    signups: Number(event.signups) || 0, channel: String(event.channel ?? "").slice(0, 40),
  };
  await store.push("metrics", clean);
  return clean;
}

export async function metricsSummary() {
  const events = await store.list("metrics");
  const sum = (k) => events.reduce((a, e) => a + (e[k] || 0), 0);
  return { summary: { posts: events.length, views: sum("views"), clicks: sum("clicks"), signups: sum("signups") }, events: events.slice(0, 50) };
}

export async function weeklyExperiment() {
  const { summary } = await metricsSummary();
  const ctr = summary.views ? (summary.clicks / summary.views) : 0;
  const proposal = {
    id: randomUUID(), kind: "experiment", status: "pending",
    title: ctr < 0.01 ? "Experiment: stronger first-2s hook + cover text" : "Experiment: CTA to waitlist vs download",
    body: `Baseline views=${summary.views} clicks=${summary.clicks} signups=${summary.signups}. ` +
      "Pre-register: ship if saves+clicks beat last week median; kill after 3 below-median posts. AI-generated disclosure stays on.",
    claimFlags: [], createdAt: new Date().toISOString(),
  };
  proposal.claimFlags = claimCheck(proposal.body).filter((f) => f !== "missing-ai-disclosure");
  await store.push("drafts", proposal);
  return proposal;
}

export function scoreLead(lead) {
  let score = 0;
  if (lead.thesisFit) score += 40;
  if (lead.warmPath) score += 30;
  if (lead.stageFit) score += 20;
  if (lead.conflict) score -= 50;
  return Math.max(0, Math.min(100, score));
}

export async function addLead(lead) {
  const clean = {
    id: randomUUID(), name: String(lead.name ?? "").slice(0, 120),
    kind: String(lead.kind ?? "sponsor").slice(0, 40),
    sourceUrl: String(lead.sourceUrl ?? "").slice(0, 500),
    stage: "researched", score: scoreLead(lead),
    draft: `Hi ${String(lead.name ?? "there").slice(0, 60)}, I build SanRemes (one person runs a whole company with AI role templates). ` +
      "Happy to share a 2-minute demo if useful. No terms in this note; reply and I will send details. [human sends this]",
    createdAt: new Date().toISOString(),
  };
  await store.push("leads", clean);
  return clean;
}

export function requireAdmin(req) {
  const token = process.env.GROWTH_ADMIN_TOKEN;
  if (!token) return false;
  return (req.headers.authorization ?? "") === `Bearer ${token}`;
}

export function requireCron(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production";
  return (req.headers.authorization ?? "") === `Bearer ${secret}`;
}

export function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

export async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}
