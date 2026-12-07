// Agent Checkpoint: durable progress for long, budget-capped runs. At 50% of a run's
// budget the findings so far are persisted; at 80% they are persisted again and the
// caller is warned the run is nearly out of budget. One append-only JSONL file, one
// line per checkpoint, so a restart or a crash loses nothing already found.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { DATA_DIR } from "./config.ts";

export const AGENT_CHECKPOINTS_FILE = "agent-checkpoints.jsonl";

export const CHECKPOINT_THRESHOLDS = [50, 80] as const;
export type CheckpointThreshold = (typeof CHECKPOINT_THRESHOLDS)[number];

export interface AgentCheckpoint {
  runId: string;
  botId: string | null;
  at: number;
  percent: number;
  threshold: CheckpointThreshold;
  budgetUsed: number;
  budgetTotal: number;
  findings: string[];
  state: string | null;
}

export interface RecordProgressInput {
  runId: string;
  botId?: string;
  budgetTotal: number;
  budgetUsed: number;
  findings?: string[];
  state?: unknown;
}

export interface RecordProgressResult {
  checkpointed: boolean;
  threshold: CheckpointThreshold | null;
  warn: boolean;
  percent: number;
}

const MAX_FINDINGS = 200;
const MAX_FINDING_CHARS = 500;
const MAX_STATE_CHARS = 65_536;

function checkpointsPath(dataDir: string): string {
  return join(dataDir, AGENT_CHECKPOINTS_FILE);
}

function validId(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 128) return false;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x1f || code === 0x7f) return false;
  }
  return true;
}

/** Every checkpoint recorded for one run, in the order they were written; corrupt lines are skipped. */
export function checkpointsFor(runId: string, dataDir: string = DATA_DIR): AgentCheckpoint[] {
  if (!validId(runId)) return [];
  const path = checkpointsPath(dataDir);
  if (!existsSync(path)) return [];
  const out: AgentCheckpoint[] = [];
  try {
    for (const line of readFileSync(path, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const parsed: unknown = JSON.parse(line);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
        const entry = parsed as Record<string, unknown>;
        if (entry.runId !== runId) continue;
        if (entry.threshold !== 50 && entry.threshold !== 80) continue;
        out.push({
          runId,
          botId: typeof entry.botId === "string" ? entry.botId : null,
          at: typeof entry.at === "number" ? entry.at : 0,
          percent: typeof entry.percent === "number" ? entry.percent : 0,
          threshold: entry.threshold,
          budgetUsed: typeof entry.budgetUsed === "number" ? entry.budgetUsed : 0,
          budgetTotal: typeof entry.budgetTotal === "number" ? entry.budgetTotal : 0,
          findings: Array.isArray(entry.findings) ? entry.findings.filter((finding): finding is string => typeof finding === "string") : [],
          state: typeof entry.state === "string" ? entry.state : null,
        });
      } catch {
        continue;
      }
    }
  } catch {
    return out;
  }
  return out;
}

/** The newest checkpoint for a run, or null when nothing was persisted yet. */
export function latestCheckpoint(runId: string, dataDir: string = DATA_DIR): AgentCheckpoint | null {
  const found = checkpointsFor(runId, dataDir);
  return found.length ? found[found.length - 1]! : null;
}

/**
 * Records progress against a run's budget. The first crossing of 50% persists a
 * checkpoint; the first crossing of 80% persists again and warns. Later calls past
 * the same threshold persist nothing. False when the run id or budget is unusable.
 */
export function recordProgress(input: RecordProgressInput, dataDir: string = DATA_DIR): RecordProgressResult | null {
  if (!validId(input.runId)) return null;
  if (typeof input.budgetTotal !== "number" || !Number.isFinite(input.budgetTotal) || input.budgetTotal <= 0) return null;
  if (typeof input.budgetUsed !== "number" || !Number.isFinite(input.budgetUsed) || input.budgetUsed < 0) return null;
  const percent = (input.budgetUsed / input.budgetTotal) * 100;
  const hit = checkpointsFor(input.runId, dataDir).map((entry) => entry.threshold);
  const threshold: CheckpointThreshold | null =
    percent >= 80 && !hit.includes(80) ? 80 : percent >= 50 && !hit.includes(50) ? 50 : null;
  if (threshold === null) return { checkpointed: false, threshold: null, warn: percent >= 80, percent };
  const findings = (input.findings ?? []).filter((finding) => typeof finding === "string").slice(0, MAX_FINDINGS)
    .map((finding) => (finding.length > MAX_FINDING_CHARS ? `${finding.slice(0, MAX_FINDING_CHARS - 1)}…` : finding));
  let state: string | null = null;
  if (input.state !== undefined) {
    try {
      const text = JSON.stringify(input.state) ?? "null";
      state = text.length > MAX_STATE_CHARS ? text.slice(0, MAX_STATE_CHARS) : text;
    } catch {
      state = null;
    }
  }
  const checkpoint: AgentCheckpoint = {
    runId: input.runId,
    botId: validId(input.botId) ? input.botId! : null,
    at: Date.now(),
    percent,
    threshold,
    budgetUsed: input.budgetUsed,
    budgetTotal: input.budgetTotal,
    findings,
    state,
  };
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  appendFileSync(checkpointsPath(dataDir), `${JSON.stringify(checkpoint)}\n`, { mode: 0o600 });
  return { checkpointed: true, threshold, warn: threshold === 80, percent };
}
