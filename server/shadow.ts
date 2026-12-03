// Shadow: an eval harness that tests a second model on real prompts, live A/B.
// The same prompt goes through two model callables; both answers, both costs
// and both latencies are recorded, and the answers are compared. This is an
// eval, not a gate: it measures agreement and difference and reports them. It
// never blocks a close (that is the Shadow Army gate) and it never calls a
// live model on its own — callers inject the callables, and the live entry
// point refuses unless the SANREMES_SHADOW_LIVE flag is explicitly set.
// Fixtures are the default proof; live runs are opt-in per run.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { DATA_DIR } from "./config.ts";

export const SHADOW_RUNS_FILE = "shadow-runs.jsonl";

/** Set to "1" to allow the live entry point; anything else refuses. */
export const SHADOW_LIVE_FLAG = "SANREMES_SHADOW_LIVE";

export interface ShadowModelCall {
  text: string;
  /** USD for this call, or null when the provider did not report one. */
  costUsd: number | null;
}

export type ShadowCallable = (prompt: string) => Promise<ShadowModelCall>;

export type ShadowDifference = "identical" | "same" | "different";

export interface ShadowRun {
  id: string;
  prompt: string;
  modelA: string;
  modelB: string;
  answerA: string;
  answerB: string;
  costAUsd: number | null;
  costBUsd: number | null;
  latencyMsA: number;
  latencyMsB: number;
  agreement: number;
  difference: ShadowDifference;
  live: boolean;
  ranAt: number;
}

export interface ShadowReport {
  runs: ShadowRun[];
  meanAgreement: number | null;
  identical: number;
  same: number;
  different: number;
  totalCostAUsd: number | null;
  totalCostBUsd: number | null;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function words(text: string): string[] {
  const normalized = normalize(text);
  return normalized ? normalized.split(" ") : [];
}

/** Word-overlap agreement between two answers, 0 to 1; 1 means the same words. */
export function answerAgreement(a: string, b: string): number {
  const setA = new Set(words(a));
  const setB = new Set(words(b));
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;
  let shared = 0;
  for (const word of setA) if (setB.has(word)) shared += 1;
  return shared / (setA.size + setB.size - shared);
}

export function differenceOf(agreement: number): ShadowDifference {
  if (agreement >= 1) return "identical";
  if (agreement >= 0.7) return "same";
  return "different";
}

export function liveShadowEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[SHADOW_LIVE_FLAG] === "1";
}

function runsPath(dataDir: string): string {
  return join(dataDir, SHADOW_RUNS_FILE);
}

function parseRun(line: string): ShadowRun | null {
  try {
    const parsed: unknown = JSON.parse(line);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const entry = parsed as Record<string, unknown>;
    if (typeof entry.id !== "string" || typeof entry.prompt !== "string") return null;
    return entry as unknown as ShadowRun;
  } catch {
    return null;
  }
}

/** Every recorded Shadow run, oldest first; corrupt lines are skipped. */
export function shadowRuns(dataDir: string = DATA_DIR): ShadowRun[] {
  const path = runsPath(dataDir);
  if (!existsSync(path)) return [];
  try {
    return readFileSync(path, "utf8").split("\n").map(parseRun).filter((entry): entry is ShadowRun => entry !== null);
  } catch {
    return [];
  }
}

function totalCost(costs: (number | null)[]): number | null {
  let sum = 0;
  for (const cost of costs) {
    if (cost === null) return null;
    sum += cost;
  }
  return sum;
}

/** Summarises a set of runs: mean agreement, difference counts, and totals. */
export function summarizeShadowRuns(runs: readonly ShadowRun[]): ShadowReport {
  const meanAgreement = runs.length
    ? runs.reduce((sum, run) => sum + run.agreement, 0) / runs.length
    : null;
  return {
    runs: [...runs],
    meanAgreement,
    identical: runs.filter((run) => run.difference === "identical").length,
    same: runs.filter((run) => run.difference === "same").length,
    different: runs.filter((run) => run.difference === "different").length,
    totalCostAUsd: totalCost(runs.map((run) => run.costAUsd)),
    totalCostBUsd: totalCost(runs.map((run) => run.costBUsd)),
  };
}

export interface RunShadowInput {
  id: string;
  prompt: string;
  modelA: string;
  modelB: string;
  callA: ShadowCallable;
  callB: ShadowCallable;
  live: boolean;
  now?: () => number;
}

/**
 * Runs one prompt through both models and records the pair. The caller owns
 * the callables: fixture stubs by default, real model calls only when the
 * caller built them behind the live flag.
 */
export async function runShadow(input: RunShadowInput, dataDir: string = DATA_DIR): Promise<ShadowRun | null> {
  if (typeof input.id !== "string" || input.id.length === 0 || input.id.length > 128) return null;
  if (typeof input.prompt !== "string" || input.prompt.length === 0) return null;
  if (typeof input.modelA !== "string" || input.modelA.length === 0) return null;
  if (typeof input.modelB !== "string" || input.modelB.length === 0) return null;
  const now = input.now ?? Date.now;
  const timed = async (call: ShadowCallable): Promise<{ result: ShadowModelCall; latencyMs: number }> => {
    const startedAt = now();
    const result = await call(input.prompt);
    return { result, latencyMs: Math.max(0, now() - startedAt) };
  };
  const [a, b] = await Promise.all([timed(input.callA), timed(input.callB)]);
  const agreement = answerAgreement(a.result.text, b.result.text);
  const run: ShadowRun = {
    id: input.id,
    prompt: input.prompt,
    modelA: input.modelA,
    modelB: input.modelB,
    answerA: a.result.text,
    answerB: b.result.text,
    costAUsd: a.result.costUsd,
    costBUsd: b.result.costUsd,
    latencyMsA: a.latencyMs,
    latencyMsB: b.latencyMs,
    agreement,
    difference: differenceOf(agreement),
    live: input.live,
    ranAt: now(),
  };
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  appendFileSync(runsPath(dataDir), `${JSON.stringify(run)}\n`, { mode: 0o600 });
  return run;
}

/**
 * Live A/B entry point. Refuses unless SANREMES_SHADOW_LIVE=1, so a live
 * second-model run can never happen by accident or by default.
 */
export async function runShadowLive(
  input: Omit<RunShadowInput, "live">,
  env: NodeJS.ProcessEnv = process.env,
  dataDir: string = DATA_DIR,
): Promise<ShadowRun | null> {
  if (!liveShadowEnabled(env)) return null;
  return runShadow({ ...input, live: true }, dataDir);
}
