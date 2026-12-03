// Joust: helpers race, only the best is kept. The same task goes to N helper
// callables; each output is scored against the task's checks, and the highest
// score wins, with latency breaking ties and entry order breaking the rest.
// The receipt names the winner, every score, and what was kept. Checks are
// small deterministic predicates — the task author states what "good" means
// up front instead of judging after the fact. Callers inject the helpers;
// nothing here calls a live model.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { DATA_DIR } from "./config.ts";

export const JOUST_RECEIPTS_FILE = "joust-receipts.jsonl";

export interface JoustCheck {
  name: string;
  test: (output: string) => boolean;
}

export interface JoustEntry {
  name: string;
  run: (task: string) => Promise<{ text: string; costUsd: number | null }>;
}

export interface JoustScore {
  entry: string;
  passed: string[];
  failed: string[];
  score: number;
  latencyMs: number;
  costUsd: number | null;
  output: string;
}

export interface JoustReceipt {
  id: string;
  task: string;
  winner: string | null;
  scores: JoustScore[];
  kept: string | null;
  ranAt: number;
}

export function containsCheck(needle: string): JoustCheck {
  return { name: `contains ${JSON.stringify(needle)}`, test: (output) => output.includes(needle) };
}

export function notContainsCheck(needle: string): JoustCheck {
  return { name: `excludes ${JSON.stringify(needle)}`, test: (output) => !output.includes(needle) };
}

export function minLengthCheck(minChars: number): JoustCheck {
  return { name: `at least ${minChars} characters`, test: (output) => output.length >= minChars };
}

export function parsesJsonCheck(): JoustCheck {
  return {
    name: "parses as JSON",
    test: (output) => {
      try {
        JSON.parse(output);
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** No unfinished scaffolding left in the output: TODO, FIXME, lorem ipsum, or a bare placeholder. */
export function noPlaceholderCheck(): JoustCheck {
  return {
    name: "no placeholder text",
    test: (output) => !/\b(todo|fixme|lorem ipsum|\[placeholder\]|xxx)\b/i.test(output),
  };
}

function receiptsPath(dataDir: string): string {
  return join(dataDir, JOUST_RECEIPTS_FILE);
}

function parseReceipt(line: string): JoustReceipt | null {
  try {
    const parsed: unknown = JSON.parse(line);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const entry = parsed as Record<string, unknown>;
    if (typeof entry.id !== "string" || typeof entry.task !== "string") return null;
    return entry as unknown as JoustReceipt;
  } catch {
    return null;
  }
}

/** Every recorded Joust receipt, oldest first; corrupt lines are skipped. */
export function joustReceipts(dataDir: string = DATA_DIR): JoustReceipt[] {
  const path = receiptsPath(dataDir);
  if (!existsSync(path)) return [];
  try {
    return readFileSync(path, "utf8").split("\n").map(parseReceipt).filter((entry): entry is JoustReceipt => entry !== null);
  } catch {
    return [];
  }
}

export interface RunJoustInput {
  id: string;
  task: string;
  entries: readonly JoustEntry[];
  checks: readonly JoustCheck[];
  now?: () => number;
}

/**
 * Races the entries over one task and keeps the best output. A helper that
 * throws scores zero and fails every check; it never takes the race down
 * with it. Returns null for an unusable race: no entries, no checks, or an
 * empty task.
 */
export async function runJoust(input: RunJoustInput, dataDir: string = DATA_DIR): Promise<JoustReceipt | null> {
  if (typeof input.id !== "string" || input.id.length === 0 || input.id.length > 128) return null;
  if (typeof input.task !== "string" || input.task.length === 0) return null;
  if (input.entries.length === 0 || input.checks.length === 0) return null;
  const now = input.now ?? Date.now;
  const scores: JoustScore[] = [];
  for (const entry of input.entries) {
    const startedAt = now();
    let text = "";
    let costUsd: number | null = null;
    let threw = false;
    try {
      const result = await entry.run(input.task);
      text = result.text;
      costUsd = result.costUsd;
    } catch {
      threw = true;
    }
    const passed: string[] = [];
    const failed: string[] = [];
    for (const check of input.checks) {
      let ok = false;
      try {
        ok = !threw && check.test(text);
      } catch {
        ok = false;
      }
      (ok ? passed : failed).push(check.name);
    }
    scores.push({ entry: entry.name, passed, failed, score: passed.length, latencyMs: Math.max(0, now() - startedAt), costUsd, output: text });
  }
  const ranked = [...scores].sort((a, b) => b.score - a.score || a.latencyMs - b.latencyMs);
  const winner = ranked[0]!;
  const receipt: JoustReceipt = {
    id: input.id,
    task: input.task,
    winner: winner.score > 0 ? winner.entry : null,
    scores,
    kept: winner.score > 0 ? winner.output : null,
    ranAt: now(),
  };
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  appendFileSync(receiptsPath(dataDir), `${JSON.stringify(receipt)}\n`, { mode: 0o600 });
  return receipt;
}
