// Checks that run before a ready-made template reaches users. The offline layers (static,
// routing, prompt) live here; the dry-run layer lives in scripts/verify-templates.mts, which
// boots a disposable fixture server. See docs/verification/README.md for what each layer proves
// and what it does not.

import { createHash } from "node:crypto";

import { AGENCY_BOT_MANIFEST, AGENCY_READY_BOTS, agencyBotManifest } from "../src/lib/agency-bots/index.ts";
import { BOTDIRECTORY_BOT_MANIFEST, BOTDIRECTORY_READY_BOTS, botdirectoryBotManifest } from "../src/lib/botdirectory-bots.ts";
import { READY_BOT_CATEGORIES, READY_BOTS, type ReadyBot } from "../src/lib/ready-bots.ts";
import { MASCOT_BODY_IDS } from "../shared/mascot-bodies.ts";
import { isSanRemesColor } from "../shared/wire.ts";
import { rankAutoPick, readyBotCandidate } from "../server/auto-pick.ts";
import { botPersona, buildSystemPrompt } from "../server/system-prompt.ts";

export type TemplateSource = "agency" | "botdirectory" | "built-in";

export type TemplateCheckLayer = "static" | "routing" | "prompt" | "dry-run";

export interface TemplateCheck {
  layer: TemplateCheckLayer;
  name: string;
  pass: boolean;
  detail: string;
}

export interface TemplateVerificationResult {
  id: string;
  source: TemplateSource;
  pass: boolean;
  checks: TemplateCheck[];
  dryRunMs?: number;
}

export interface TemplateVerificationReport {
  generatedAt: string;
  commit: string;
  version: string;
  scope: string;
  templateCount: number;
  templateHash: string;
  collectionChecks: TemplateCheck[];
  summary: {
    total: number;
    passed: number;
    failed: number;
    bySource: Record<TemplateSource, { total: number; passed: number }>;
    byLayer: Record<TemplateCheckLayer, { total: number; passed: number }>;
  };
  failures: Array<{ id: string; source: TemplateSource; failedChecks: TemplateCheck[] }>;
  results: TemplateVerificationResult[];
}

export const TEMPLATE_ROUTING_TOP_N = 3;

const SOUL_MIN_CHARS = 200;
const SOUL_MAX_BYTES = 24_000;
const DESCRIPTION_MAX_CHARS = 120;
const NOTES_PATH = /^(MEMORY\.md|memory\/[a-z0-9-]+\.md)$/;
const AGENCY_SOURCE = /^(?:[a-z0-9-]+\/)+[a-z0-9-]+\.md$/;
const DIVISION_COLOR = /^#[0-9A-F]{6}$/;

export function templateSource(bot: ReadyBot): TemplateSource {
  if (bot.id.startsWith("agency-")) return "agency";
  if (bot.id.startsWith("botdirectory-")) return "botdirectory";
  return "built-in";
}

export function templateHash(bot: ReadyBot): string {
  return createHash("sha256")
    .update([bot.id, bot.title, bot.description, bot.soul, ...bot.tryAsking].join("\n"))
    .digest("hex");
}

export function allTemplatesHash(bots: readonly ReadyBot[] = READY_BOTS): string {
  return createHash("sha256").update(bots.map(templateHash).join("\n")).digest("hex");
}

export function soulSnippet(bot: ReadyBot): string {
  return bot.soul.trim().slice(0, 60);
}

/** A template passes when every static, prompt, and dry-run check passes and at least one of
 * its own "try asking" prompts surfaces it in the top TEMPLATE_ROUTING_TOP_N auto-pick ranks.
 * Routing is per-prompt by design: a generic prompt ("What is wrong with this layout?") can
 * legitimately match many templates, so demanding every prompt rank top 3 would fail
 * templates for the router's keyword overlap, not for anything wrong with the template.
 * Measured 11 Dec 2026: 907 of 966 prompts rank top 3, and all 322 templates surface on at
 * least one of their own prompts. */
export function templatePasses(checks: readonly TemplateCheck[]): boolean {
  const byLayer = (layer: TemplateCheckLayer) => checks.filter((entry) => entry.layer === layer);
  const routing = byLayer("routing");
  return byLayer("static").every((entry) => entry.pass)
    && byLayer("prompt").every((entry) => entry.pass)
    && byLayer("dry-run").every((entry) => entry.pass)
    && routing.length > 0 && routing.some((entry) => entry.pass);
}

function check(layer: TemplateCheckLayer, name: string, pass: boolean, detail: string): TemplateCheck {
  return { layer, name, pass, detail };
}

function staticChecks(bot: ReadyBot): TemplateCheck[] {
  const source = templateSource(bot);
  const checks: TemplateCheck[] = [];
  const soulBytes = new TextEncoder().encode(bot.soul).length;
  const fieldsFilled = [bot.id, bot.name, bot.title, bot.description, bot.soul]
    .every((field) => field.trim() !== "");

  checks.push(check("static", "fields-non-empty", fieldsFilled,
    fieldsFilled ? "id, name, title, description, soul all non-empty" : "one of id, name, title, description, soul is empty"));
  checks.push(check("static", "description-length",
    bot.description.length <= DESCRIPTION_MAX_CHARS,
    `description is ${bot.description.length} chars (max ${DESCRIPTION_MAX_CHARS})`));
  checks.push(check("static", "soul-length",
    bot.soul.length > SOUL_MIN_CHARS && soulBytes < SOUL_MAX_BYTES,
    `soul is ${bot.soul.length} chars / ${soulBytes} bytes (must be >${SOUL_MIN_CHARS} chars, <${SOUL_MAX_BYTES} bytes)`));
  checks.push(check("static", "category-valid",
    READY_BOT_CATEGORIES.includes(bot.category),
    `category "${bot.category}" ${READY_BOT_CATEGORIES.includes(bot.category) ? "is" : "is NOT"} a gallery category`));
  checks.push(check("static", "look-valid",
    isSanRemesColor(bot.look.color) && MASCOT_BODY_IDS.includes(bot.look.mascotBody),
    `color "${bot.look.color}" ${isSanRemesColor(bot.look.color) ? "valid" : "INVALID"}, mascot body "${bot.look.mascotBody}" ${MASCOT_BODY_IDS.includes(bot.look.mascotBody) ? "valid" : "INVALID"}`));

  checks.push(check("static", "try-asking-count",
    source === "agency" ? bot.tryAsking.length === 3 : bot.tryAsking.length >= 2,
    `has ${bot.tryAsking.length} "try asking" prompts (${source === "agency" ? "agency needs exactly 3" : "needs at least 2"})`));
  checks.push(check("static", "try-asking-non-empty",
    bot.tryAsking.every((prompt) => prompt.trim() !== ""),
    bot.tryAsking.every((prompt) => prompt.trim() !== "") ? "all prompts non-empty" : "an empty prompt"));

  const paused = (bot.routines ?? []).every((routine) => routine.enabled === false);
  checks.push(check("static", "routines-paused", paused,
    paused ? "all bundled routines are paused" : "a bundled routine is enabled"));
  const notesOk = Object.keys(bot.notes ?? {}).every((path) => NOTES_PATH.test(path));
  checks.push(check("static", "notes-paths", notesOk,
    notesOk ? "note paths stay under the memory folder" : "a note path escapes the memory folder"));

  if (source === "agency") {
    const ids = new Set(AGENCY_READY_BOTS.map((candidate) => candidate.id));
    checks.push(check("static", "partner-resolves",
      !bot.partner || ids.has(bot.partner),
      bot.partner ? `partner "${bot.partner}" ${ids.has(bot.partner) ? "resolves" : "does NOT resolve"}` : "no partner"));
    const entry = agencyBotManifest(bot.id);
    checks.push(check("static", "manifest-1-to-1",
      !!entry && entry.description === bot.description && entry.division.trim() !== ""
        && entry.divisionIcon.trim() !== "" && DIVISION_COLOR.test(entry.divisionColor)
        && AGENCY_SOURCE.test(entry.source),
      entry
        ? `manifest entry ${entry.division}/${entry.source}${entry.description === bot.description ? "" : " (description MISMATCH)"}`
        : "no manifest entry"));
  }

  if (source === "botdirectory") {
    const entry = botdirectoryBotManifest(bot.id);
    const slug = bot.id.replace("botdirectory-", "");
    checks.push(check("static", "manifest-1-to-1",
      !!entry && entry.slug === slug && entry.source === `https://botdirectory.ai/bots/${slug}/`
        && entry.contributor.length > 0,
      entry
        ? `manifest entry slug "${entry.slug}", source ${entry.source}`
        : "no manifest entry"));
    checks.push(check("static", "no-unavailable-services",
      !/grok/i.test(bot.soul) && !bot.soul.includes("x.com") && !/\$\d/.test(bot.soul),
      "soul promises no service SanRemes does not have"));
  }

  return checks;
}

export function collectionChecks(bots: readonly ReadyBot[] = READY_BOTS): TemplateCheck[] {
  const checks: TemplateCheck[] = [];
  const ids = bots.map((bot) => bot.id);
  checks.push(check("static", "ids-unique",
    new Set(ids).size === ids.length,
    `${ids.length} templates, ${new Set(ids).size} unique ids`));
  checks.push(check("static", "counts",
    AGENCY_READY_BOTS.length === 283 && BOTDIRECTORY_READY_BOTS.length === 21
      && AGENCY_BOT_MANIFEST.length === 283 && BOTDIRECTORY_BOT_MANIFEST.length === 21
      && bots.length === 322,
    `agency ${AGENCY_READY_BOTS.length}, botdirectory ${BOTDIRECTORY_READY_BOTS.length}, total ${bots.length} (expect 283 + 21 + 18 = 322)`));
  const galleryOrder = READY_BOTS.slice(0, AGENCY_READY_BOTS.length);
  checks.push(check("static", "gallery-order",
    galleryOrder.every((bot, index) => bot === AGENCY_READY_BOTS[index]),
    "agency templates lead the gallery in order"));
  return checks;
}

function routingChecks(bot: ReadyBot, candidates: ReturnType<typeof readyBotCandidate>[]): TemplateCheck[] {
  return bot.tryAsking.map((prompt) => {
    const ranking = rankAutoPick(prompt, [], candidates);
    const rank = ranking.findIndex((entry) => entry.candidate.id === bot.id) + 1;
    const entry = rank > 0 ? ranking[rank - 1] : undefined;
    return check("routing", "try-asking-routes-to-template",
      rank > 0 && rank <= TEMPLATE_ROUTING_TOP_N,
      rank > 0
        ? `"${prompt.slice(0, 60)}${prompt.length > 60 ? "…" : ""}" → rank ${rank} (score ${entry?.score ?? "?"})`
        : `"${prompt.slice(0, 60)}${prompt.length > 60 ? "…" : ""}" → not ranked`);
  });
}

function promptChecks(bot: ReadyBot): TemplateCheck[] {
  const built = buildSystemPrompt(botPersona(bot), bot.soul, []);
  const soulSection = built.sections.find((section) => section.id === "soul");
  const snippet = soulSnippet(bot);
  return [
    check("prompt", "soul-section-present",
      !!soulSection && soulSection.text.trim() !== "",
      soulSection ? "system prompt has a non-empty Standing instructions section" : "no soul section in the system prompt"),
    check("prompt", "soul-reaches-model",
      built.text.includes(snippet),
      built.text.includes(snippet)
        ? "the soul's text appears in the system prompt the model receives"
        : "the soul's text is MISSING from the system prompt"),
  ];
}

export function verifyTemplateStaticPrompt(bot: ReadyBot): TemplateCheck[] {
  return [...staticChecks(bot), ...promptChecks(bot)];
}

export function verifyTemplatesOffline(bots: readonly ReadyBot[] = READY_BOTS): TemplateVerificationResult[] {
  const candidates = bots.map((bot) => readyBotCandidate(bot));
  return bots.map((bot) => {
    const checks = [...staticChecks(bot), ...routingChecks(bot, candidates), ...promptChecks(bot)];
    return { id: bot.id, source: templateSource(bot), pass: templatePasses(checks), checks };
  });
}

export function summarizeResults(results: readonly TemplateVerificationResult[]): TemplateVerificationReport["summary"] {
  const bySource: Record<TemplateSource, { total: number; passed: number }> = {
    agency: { total: 0, passed: 0 },
    botdirectory: { total: 0, passed: 0 },
    "built-in": { total: 0, passed: 0 },
  };
  const byLayer: Record<TemplateCheckLayer, { total: number; passed: number }> = {
    static: { total: 0, passed: 0 },
    routing: { total: 0, passed: 0 },
    prompt: { total: 0, passed: 0 },
    "dry-run": { total: 0, passed: 0 },
  };
  for (const result of results) {
    bySource[result.source].total += 1;
    if (result.pass) bySource[result.source].passed += 1;
    for (const entry of result.checks) {
      byLayer[entry.layer].total += 1;
      if (entry.pass) byLayer[entry.layer].passed += 1;
    }
  }
  return {
    total: results.length,
    passed: results.filter((result) => result.pass).length,
    failed: results.filter((result) => !result.pass).length,
    bySource,
    byLayer,
  };
}
