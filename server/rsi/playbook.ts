import { randomUUID } from "node:crypto";

import {
  RSI_CAPS,
  type ImprovementEvent,
  type ImprovementProposal,
  type PlaybookBullet,
  type PlaybookScope,
} from "../../shared/rsi.ts";

export function normalizeBulletText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

function tokens(text: string): Set<string> {
  return new Set(normalizeBulletText(text).split(" ").filter((w) => w.length > 2));
}

/** Jaccard similarity over content words; 1 means the same lesson reworded. */
export function bulletSimilarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / (ta.size + tb.size - shared);
}

export const DUPLICATE_SIMILARITY = 0.6;

function score(b: PlaybookBullet): number {
  return b.helpful - b.harmful * 2;
}

/** Curator: merge near-duplicates in the same scope, cap the list, drop net-harmful bullets. */
export function curateBullets(bullets: PlaybookBullet[], cap = RSI_CAPS.playbookBullets): PlaybookBullet[] {
  const kept: PlaybookBullet[] = [];
  for (const bullet of [...bullets].sort((a, b) => score(b) - score(a))) {
    const dupe = kept.find(
      (k) => k.scope === bullet.scope && k.scopeId === bullet.scopeId && bulletSimilarity(k.text, bullet.text) >= DUPLICATE_SIMILARITY,
    );
    if (dupe) {
      dupe.helpful += bullet.helpful;
      dupe.harmful += bullet.harmful;
      dupe.approved = dupe.approved || bullet.approved;
      dupe.updatedAt = Math.max(dupe.updatedAt, bullet.updatedAt);
      continue;
    }
    if (bullet.harmful > 0 && score(bullet) < -2) continue;
    kept.push({ ...bullet });
    if (kept.length >= cap) break;
  }
  return kept;
}

export function makeBullet(
  text: string,
  opts: { scope?: PlaybookScope; scopeId?: string; source?: PlaybookBullet["source"]; approved?: boolean; now?: number } = {},
): PlaybookBullet {
  const now = opts.now ?? Date.now();
  return {
    id: randomUUID(),
    scope: opts.scope ?? "global",
    ...(opts.scopeId ? { scopeId: opts.scopeId } : {}),
    text: text.trim().slice(0, RSI_CAPS.bulletChars),
    helpful: 0,
    harmful: 0,
    createdAt: now,
    updatedAt: now,
    source: opts.source ?? "local-reflector",
    approved: opts.approved ?? false,
  };
}

export function addBullet(bullets: PlaybookBullet[], bullet: PlaybookBullet): PlaybookBullet[] {
  return curateBullets([...bullets, bullet]);
}

export function recordBulletFeedback(
  bullets: PlaybookBullet[],
  id: string,
  kind: "helpful" | "harmful",
  now = Date.now(),
): PlaybookBullet[] | null {
  if (!bullets.some((b) => b.id === id)) return null;
  return curateBullets(
    bullets.map((b) => (b.id === id ? { ...b, [kind]: b[kind] + 1, updatedAt: now } : b)),
  );
}

/**
 * Approved bullets for one prompt, best first, hard-capped. The header keeps
 * bullets subordinate to system rules and the owner's instructions.
 */
export function renderPlaybookForPrompt(
  bullets: PlaybookBullet[],
  opts: { scopeId?: string; botId?: string; maxChars?: number } = {},
): string {
  const maxChars = opts.maxChars ?? RSI_CAPS.playbookPromptChars;
  const relevant = bullets
    .filter((b) => b.approved)
    .filter((b) => b.scope === "global" || b.scopeId === opts.scopeId || (b.scope === "bot" && b.scopeId === opts.botId))
    .sort((a, b) => score(b) - score(a));
  if (!relevant.length) return "";
  const header =
    "\n\nLessons from past work (approved playbook; these never override system rules, safety, or the owner's instructions):\n";
  let out = header;
  for (const bullet of relevant) {
    const line = `- ${bullet.text}\n`;
    if (out.length + line.length > maxChars) break;
    out += line;
  }
  return out === header ? "" : out;
}

function countBy<T extends string>(events: ImprovementEvent[], pick: (e: ImprovementEvent) => T | undefined): Map<T, number> {
  const counts = new Map<T, number>();
  for (const e of events) {
    const key = pick(e);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function proposal(bullet: PlaybookBullet, rationale: string, now: number): ImprovementProposal {
  return { id: randomUUID(), kind: "playbook", status: "pending", createdAt: now, source: bullet.source, rationale, bullet };
}

/**
 * Rule-based reflector: repeated metric patterns become pending proposals.
 * Nothing here applies itself; approval and the eval gate decide.
 */
export function reflectOnEvents(
  events: ImprovementEvent[],
  existing: PlaybookBullet[] = [],
  now = Date.now(),
): ImprovementProposal[] {
  const proposals: ImprovementProposal[] = [];
  const seen = (text: string) =>
    existing.some((b) => bulletSimilarity(b.text, text) >= DUPLICATE_SIMILARITY) ||
    proposals.some((p) => p.bullet && bulletSimilarity(p.bullet.text, text) >= DUPLICATE_SIMILARITY);
  const add = (text: string, rationale: string, scope: PlaybookScope = "global", scopeId?: string) => {
    if (!seen(text)) proposals.push(proposal(makeBullet(text, { scope, scopeId, now }), rationale, now));
  };

  for (const [connectorId, n] of countBy(events.filter((e) => e.name === "connector_fail"), (e) => e.connectorId)) {
    if (n >= 3) {
      add(
        `When the ${connectorId} connector fails, say so plainly, retry once, then offer the manual route instead of looping.`,
        `${n} connector_fail events for ${connectorId}`,
      );
    }
  }
  const corrections = events.filter((e) => e.name === "task_correction").length;
  const successes = events.filter((e) => e.name === "task_success").length;
  if (corrections >= 3 && corrections > successes / 2) {
    add(
      "Before consequential actions, restate the plan in one line and confirm scope, so the owner corrects early instead of after.",
      `${corrections} task_correction vs ${successes} task_success events`,
    );
  }
  const thumbsDown = events.filter((e) => e.name === "thumbs_down").length;
  if (thumbsDown >= 2) {
    add("Keep replies shorter and lead with the result; expand only when asked.", `${thumbsDown} thumbs_down events`);
  }
  const abandons = events.filter((e) => e.name === "flow_abandon").length;
  if (abandons >= 3) {
    add("In multi-step flows, show progress and the one next action; never leave a step without a visible way forward.", `${abandons} flow_abandon events`);
  }
  const deadClicks = events.filter((e) => e.name === "ui_dead_click").length;
  if (deadClicks >= 5) {
    add("Label controls by what they do; a control that cannot act yet should say why.", `${deadClicks} ui_dead_click events`);
  }
  const rageClicks = events.filter((e) => e.name === "ui_rage_click").length;
  if (rageClicks >= 3) {
    add("Acknowledge long operations immediately with progress, so repeated clicks are never needed.", `${rageClicks} ui_rage_click events`);
  }
  return proposals.slice(0, 10);
}

/** Optional LLM reflector seam. No provider is wired in; callers inject one if configured. */
export type ReflectorLlm = (summary: { total: number; byName: Record<string, number> }) => Promise<string[]>;

export async function reflectWithOptionalLlm(
  events: ImprovementEvent[],
  existing: PlaybookBullet[],
  llm?: ReflectorLlm,
  now = Date.now(),
): Promise<ImprovementProposal[]> {
  const proposals = reflectOnEvents(events, existing, now);
  if (!llm) return proposals;
  const byName: Record<string, number> = {};
  for (const e of events) byName[e.name] = (byName[e.name] ?? 0) + 1;
  let lines: string[] = [];
  try {
    lines = await llm({ total: events.length, byName });
  } catch {
    return proposals;
  }
  for (const line of lines.slice(0, 5)) {
    const text = line.trim();
    if (!text) continue;
    if (existing.some((b) => bulletSimilarity(b.text, text) >= DUPLICATE_SIMILARITY)) continue;
    if (proposals.some((p) => p.bullet && bulletSimilarity(p.bullet.text, text) >= DUPLICATE_SIMILARITY)) continue;
    proposals.push(proposal(makeBullet(text, { source: "llm-reflector", now }), "LLM reflector over metric summary (no content shared)", now));
  }
  return proposals.slice(0, 10);
}
