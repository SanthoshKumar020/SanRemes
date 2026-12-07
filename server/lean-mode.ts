// Lean mode: a cheap-model subagent run with a dollar cap, auto-escalation, and
// an honest cost receipt. The cheap route is the free-model chain
// (server/drivers/openrouter-free.ts); the strong route is whatever the caller
// already runs the turn on, passed in as a model id. A run never invents a
// price: when a model call reports no cost, the receipt says so instead of
// guessing one. Receipts append to one JSONL file, one line per run.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { DATA_DIR } from "./config.ts";
import { FREE_MODEL_PREFERENCE } from "./drivers/openrouter-free.ts";

export const LEAN_MODE_RECEIPTS_FILE = "lean-mode-receipts.jsonl";

export interface LeanModelCall {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
  /** USD for this call, or null when the provider did not report one. */
  costUsd: number | null;
}

export interface LeanModelResult extends LeanModelCall {
  ok: boolean;
  error?: string;
}

export type LeanRunner = (task: string, model: string) => Promise<LeanModelResult>;

export interface LeanModeConfig {
  /** Cheap model tried first; defaults to the first preferred free model. */
  cheapModel?: string;
  /** Strong model used on escalation; when absent, a failed cheap run is not escalated. */
  strongModel?: string;
  /** Hard dollar cap for this run: cheap + strong cost together must stay under it. */
  capUsd: number;
  /** USD already spent against the cap before this run (same session, same cap). */
  spentUsd?: number;
}

export interface LeanReceipt {
  runId: string;
  task: string;
  cheapModel: string;
  strongModel: string | null;
  modelUsed: string | null;
  escalated: boolean;
  refusedOverCap: boolean;
  ok: boolean;
  error: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  capUsd: number;
  spentBeforeUsd: number;
  startedAt: number;
  finishedAt: number;
  ms: number;
}

export interface LeanRunResult {
  receipt: LeanReceipt;
  text: string | null;
}

export function defaultCheapModel(): string {
  return FREE_MODEL_PREFERENCE[0]!;
}

function validUsd(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function receiptsPath(dataDir: string): string {
  return join(dataDir, LEAN_MODE_RECEIPTS_FILE);
}

function parseReceipt(line: string): LeanReceipt | null {
  try {
    const parsed: unknown = JSON.parse(line);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const entry = parsed as Record<string, unknown>;
    if (typeof entry.runId !== "string" || typeof entry.task !== "string") return null;
    return entry as unknown as LeanReceipt;
  } catch {
    return null;
  }
}

/** Every lean receipt in the file, oldest first; corrupt lines are skipped. */
export function leanReceipts(dataDir: string = DATA_DIR): LeanReceipt[] {
  const path = receiptsPath(dataDir);
  if (!existsSync(path)) return [];
  try {
    return readFileSync(path, "utf8").split("\n").map(parseReceipt).filter((entry): entry is LeanReceipt => entry !== null);
  } catch {
    return [];
  }
}

function appendReceipt(receipt: LeanReceipt, dataDir: string): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  appendFileSync(receiptsPath(dataDir), `${JSON.stringify(receipt)}\n`, { mode: 0o600 });
}

function baseReceipt(runId: string, task: string, config: LeanModeConfig, startedAt: number): LeanReceipt {
  return {
    runId,
    task,
    cheapModel: config.cheapModel ?? defaultCheapModel(),
    strongModel: config.strongModel ?? null,
    modelUsed: null,
    escalated: false,
    refusedOverCap: false,
    ok: false,
    error: null,
    inputTokens: null,
    outputTokens: null,
    costUsd: null,
    capUsd: config.capUsd,
    spentBeforeUsd: config.spentUsd ?? 0,
    startedAt,
    finishedAt: startedAt,
    ms: 0,
  };
}

function finish(receipt: LeanReceipt, startedAt: number, dataDir: string): LeanReceipt {
  receipt.finishedAt = Date.now();
  receipt.ms = receipt.finishedAt - startedAt;
  appendReceipt(receipt, dataDir);
  return receipt;
}

function totalCost(...costs: (number | null)[]): number | null {
  let sum = 0;
  for (const cost of costs) {
    if (cost === null) return null;
    sum += cost;
  }
  return sum;
}

/**
 * Runs a task on the cheap model first. A failed cheap run escalates to the
 * strong model once, when one is configured and the cap still allows it. A
 * run whose cost would pass the cap is refused before the call, not after.
 * The receipt always records what actually happened, including a refusal.
 */
export async function runLean(
  runId: string,
  task: string,
  config: LeanModeConfig,
  run: LeanRunner,
  dataDir: string = DATA_DIR,
): Promise<LeanRunResult | null> {
  if (typeof runId !== "string" || runId.length === 0 || runId.length > 128) return null;
  if (typeof task !== "string" || task.length === 0) return null;
  if (!validUsd(config.capUsd)) return null;
  const spentBefore = validUsd(config.spentUsd) ? config.spentUsd! : 0;
  if (spentBefore >= config.capUsd) {
    const startedAt = Date.now();
    const receipt = baseReceipt(runId, task, config, startedAt);
    receipt.refusedOverCap = true;
    receipt.error = "Dollar cap already reached before this run started.";
    return { receipt: finish(receipt, startedAt, dataDir), text: null };
  }
  const startedAt = Date.now();
  const receipt = baseReceipt(runId, task, config, startedAt);
  let cheap: LeanModelResult;
  try {
    cheap = await run(task, receipt.cheapModel);
  } catch (error) {
    cheap = { text: "", inputTokens: null, outputTokens: null, costUsd: null, ok: false, error: error instanceof Error ? error.message : "Cheap model call failed." };
  }
  if (cheap.ok) {
    receipt.modelUsed = receipt.cheapModel;
    receipt.ok = true;
    receipt.inputTokens = cheap.inputTokens;
    receipt.outputTokens = cheap.outputTokens;
    receipt.costUsd = cheap.costUsd;
    return { receipt: finish(receipt, startedAt, dataDir), text: cheap.text };
  }
  const cheapCost = cheap.costUsd ?? 0;
  if (!receipt.strongModel) {
    receipt.ok = false;
    receipt.error = cheap.error ?? "Cheap model run failed.";
    receipt.costUsd = cheap.costUsd;
    return { receipt: finish(receipt, startedAt, dataDir), text: null };
  }
  if (spentBefore + cheapCost >= config.capUsd) {
    receipt.ok = false;
    receipt.refusedOverCap = true;
    receipt.error = "Dollar cap reached: the cheap run failed and escalation would pass the cap.";
    receipt.costUsd = cheap.costUsd;
    return { receipt: finish(receipt, startedAt, dataDir), text: null };
  }
  receipt.escalated = true;
  let strong: LeanModelResult;
  try {
    strong = await run(task, receipt.strongModel);
  } catch (error) {
    strong = { text: "", inputTokens: null, outputTokens: null, costUsd: null, ok: false, error: error instanceof Error ? error.message : "Strong model call failed." };
  }
  receipt.modelUsed = receipt.strongModel;
  receipt.ok = strong.ok;
  receipt.error = strong.ok ? null : (strong.error ?? "Strong model run failed.");
  receipt.inputTokens = strong.inputTokens;
  receipt.outputTokens = strong.outputTokens;
  receipt.costUsd = totalCost(cheap.costUsd, strong.costUsd);
  return { receipt: finish(receipt, startedAt, dataDir), text: strong.ok ? strong.text : null };
}
