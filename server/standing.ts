// Standing: trust tiers a worker earns before acting alone. A bot's record is small —
// a score moved by clean runs, denied actions and failed actions — and the tier it
// maps to decides which otherwise-allowed tool classes still ask a person. Enforcement
// is per bot and off until the person turns it on, so a bot with no record, or with
// enforcement off, is decided exactly as Layer C decides it.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";
import type { GovernanceToolClass, GovernanceVerdict } from "./governance/types.ts";

export const STANDING_FILE = "standing.json";

export type StandingTier = "new" | "earning" | "trusted" | "restricted";
export type StandingOutcome = "clean" | "denied" | "failed";

export interface StandingRecord {
  botId: string;
  score: number;
  cleanRuns: number;
  denied: number;
  failed: number;
  enforced: boolean;
  updatedAt: string;
}

const OUTCOME_DELTA: Record<StandingOutcome, number> = { clean: 1, denied: -5, failed: -2 };
const MAX_BOTS = 500;

/** The tier a score earns: clean runs climb it, a denied or failed action drops it. */
export function tierForScore(score: number): StandingTier {
  if (score < 0) return "restricted";
  if (score >= 10) return "trusted";
  if (score >= 3) return "earning";
  return "new";
}

/** Tool classes a tier may still not run unsupervised, even when the manifest allows them. */
const ASK_CLASSES: Record<StandingTier, readonly GovernanceToolClass[]> = {
  restricted: ["shell", "file-write", "file-delete", "computer-use", "send", "network", "other"],
  new: ["shell", "file-write", "file-delete", "computer-use", "send"],
  earning: ["shell", "send"],
  trusted: [],
};

function standingPath(dataDir: string): string {
  return join(dataDir, STANDING_FILE);
}

function readRecords(dataDir: string): Map<string, StandingRecord> {
  const path = standingPath(dataDir);
  const records = new Map<string, StandingRecord>();
  if (!existsSync(path)) return records;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return records;
    const bots = (parsed as { bots?: unknown }).bots;
    if (!bots || typeof bots !== "object" || Array.isArray(bots)) return records;
    for (const [botId, value] of Object.entries(bots as Record<string, unknown>)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const entry = value as Record<string, unknown>;
      const score = typeof entry.score === "number" && Number.isFinite(entry.score) ? entry.score : 0;
      records.set(botId, {
        botId,
        score,
        cleanRuns: typeof entry.cleanRuns === "number" ? entry.cleanRuns : 0,
        denied: typeof entry.denied === "number" ? entry.denied : 0,
        failed: typeof entry.failed === "number" ? entry.failed : 0,
        enforced: entry.enforced === true,
        updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : new Date().toISOString(),
      });
      if (records.size >= MAX_BOTS) break;
    }
  } catch {
    return records;
  }
  return records;
}

function writeRecords(dataDir: string, records: Map<string, StandingRecord>): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const bots: Record<string, StandingRecord> = {};
  for (const [botId, record] of [...records.entries()].sort((a, b) => a[0].localeCompare(b[0]))) bots[botId] = record;
  writeFileAtomic(standingPath(dataDir), `${JSON.stringify({ version: 1, bots }, null, 2)}\n`, { mode: 0o600 });
}

function validBotId(botId: string): boolean {
  return typeof botId === "string" && botId.length > 0 && botId.length <= 128;
}

/** This bot's record and tier, or null when it has no record yet. */
export function standingFor(botId: string, dataDir: string = DATA_DIR): { record: StandingRecord; tier: StandingTier } | null {
  if (!validBotId(botId)) return null;
  const record = readRecords(dataDir).get(botId);
  if (!record) return null;
  return { record, tier: tierForScore(record.score) };
}

/** Every bot with a record, newest first. */
export function listStanding(dataDir: string = DATA_DIR): Array<{ record: StandingRecord; tier: StandingTier }> {
  return [...readRecords(dataDir).values()]
    .map((record) => ({ record, tier: tierForScore(record.score) }))
    .sort((a, b) => b.record.updatedAt.localeCompare(a.record.updatedAt) || a.record.botId.localeCompare(b.record.botId));
}

/**
 * Moves a bot's score for one outcome: a clean run earns one point, a denied action
 * loses five, a failed action loses two. False when the bot id is not usable.
 */
export function recordStanding(botId: string, outcome: StandingOutcome, dataDir: string = DATA_DIR): StandingRecord | null {
  if (!validBotId(botId)) return null;
  const records = readRecords(dataDir);
  const previous = records.get(botId);
  const record: StandingRecord = {
    botId,
    score: (previous?.score ?? 0) + OUTCOME_DELTA[outcome],
    cleanRuns: (previous?.cleanRuns ?? 0) + (outcome === "clean" ? 1 : 0),
    denied: (previous?.denied ?? 0) + (outcome === "denied" ? 1 : 0),
    failed: (previous?.failed ?? 0) + (outcome === "failed" ? 1 : 0),
    enforced: previous?.enforced ?? false,
    updatedAt: new Date().toISOString(),
  };
  records.set(botId, record);
  writeRecords(dataDir, records);
  return record;
}

/** Turns trust gating on or off for one bot; false when the bot id is not usable. */
export function setStandingEnforced(botId: string, enforced: boolean, dataDir: string = DATA_DIR): boolean {
  if (!validBotId(botId)) return false;
  const records = readRecords(dataDir);
  const previous = records.get(botId);
  records.set(botId, {
    botId,
    score: previous?.score ?? 0,
    cleanRuns: previous?.cleanRuns ?? 0,
    denied: previous?.denied ?? 0,
    failed: previous?.failed ?? 0,
    enforced,
    updatedAt: new Date().toISOString(),
  });
  writeRecords(dataDir, records);
  return true;
}

export interface StandingGateResult {
  verdict: "ask";
  rule: string;
  reason: string;
}

/**
 * The standing check on an otherwise-allowed call: null when standing has no opinion
 * (no record, enforcement off, a trusted tier, or a class the tier may run), an ask
 * verdict naming the tier when the bot has not earned that class unsupervised.
 */
export function standingGate(botId: string, toolClass: GovernanceToolClass, verdict: GovernanceVerdict, dataDir: string = DATA_DIR): StandingGateResult | null {
  if (verdict !== "allow") return null;
  const found = standingFor(botId, dataDir);
  if (!found || !found.record.enforced) return null;
  if (!ASK_CLASSES[found.tier].includes(toolClass)) return null;
  return {
    verdict: "ask",
    rule: `standing.${found.tier}`,
    reason: `This bot's standing is ${found.tier} (score ${found.record.score}), so ${toolClass} actions ask a person until it earns more trust.`,
  };
}
