import { readFileSync, writeFileSync } from "node:fs";

/** One recorded attempt at fixing a problem. Predictions are written before evaluation; outcomes after. */
export interface SimAttempt {
  /** Optimizer round the attempt belongs to. */
  round: number;
  /** Identifier of the evaluation sample the attempt was judged on. */
  sample: string;
  /** True when the selector chose this candidate that round, even if some predicted fixes failed. */
  accepted: boolean;
  /** True when the attempt was reconstructed from an earlier run rather than recorded live. */
  backfilled: boolean;
  /** What the edit changed and why. */
  what: string;
  /** Files the edit touched, relative to the repo root. */
  files: readonly string[];
  /** Tasks expected to be fixed, recorded before evaluation. */
  predicted: readonly string[];
  /** Predicted tasks the edit actually fixed, recorded after evaluation. */
  fixed: readonly string[];
  /** Predicted tasks the edit did not fix, recorded after evaluation. */
  missed: readonly string[];
  /** Tasks passed on the evolve set after evaluation. */
  passed: number;
  /** Tasks in the evolve set after evaluation. */
  total: number;
  /** Provenance: domain, benchmark and policy model behind the attempt. */
  domain: string;
}

/** One root-cause hypothesis and every attempt made against it. */
export interface SimProblem {
  /** Stable id such as "P1". */
  id: string;
  /** The root-cause hypothesis, in the proposer's own words. */
  name: string;
  /** Optimizer round the problem was first opened in. */
  opened_round: number;
  attempts: readonly SimAttempt[];
}

/** Self-Improvement Memory: the optimizer's ledger for one run. */
export interface SimMemory {
  /** Numeric part of the next problem id to allocate. */
  next_id: number;
  /** Source run this memory was carried from, such as "v0.1.38/copilot", or null. */
  carried_from: string | null;
  /** Merged problem ids and the surviving id each now means, such as { P6: "P5" }. */
  aliases: Record<string, string>;
  problems: readonly SimProblem[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function parseAttempt(value: unknown): SimAttempt {
  if (!isRecord(value)) throw new Error("SIM attempt must be an object");
  const { round, sample, accepted, backfilled, what, files, predicted, fixed, missed, passed, total, domain } = value;
  if (typeof round !== "number" || !Number.isInteger(round) || round < 0) throw new Error("SIM attempt round must be a non-negative integer");
  if (typeof sample !== "string") throw new Error("SIM attempt sample must be a string");
  if (typeof accepted !== "boolean") throw new Error("SIM attempt accepted must be a boolean");
  if (typeof backfilled !== "boolean") throw new Error("SIM attempt backfilled must be a boolean");
  if (typeof what !== "string") throw new Error("SIM attempt what must be a string");
  if (!isStringArray(files)) throw new Error("SIM attempt files must be an array of strings");
  if (!isStringArray(predicted)) throw new Error("SIM attempt predicted must be an array of strings");
  if (!isStringArray(fixed)) throw new Error("SIM attempt fixed must be an array of strings");
  if (!isStringArray(missed)) throw new Error("SIM attempt missed must be an array of strings");
  if (typeof passed !== "number" || !Number.isInteger(passed) || passed < 0) throw new Error("SIM attempt passed must be a non-negative integer");
  if (typeof total !== "number" || !Number.isInteger(total) || total < 0) throw new Error("SIM attempt total must be a non-negative integer");
  if (typeof domain !== "string") throw new Error("SIM attempt domain must be a string");
  return { round, sample, accepted, backfilled, what, files, predicted, fixed, missed, passed, total, domain };
}

function parseProblem(value: unknown): SimProblem {
  if (!isRecord(value)) throw new Error("SIM problem must be an object");
  const { id, name, opened_round, attempts } = value;
  if (typeof id !== "string" || id.length === 0) throw new Error("SIM problem id must be a non-empty string");
  if (typeof name !== "string" || name.length === 0) throw new Error("SIM problem name must be a non-empty string");
  if (typeof opened_round !== "number" || !Number.isInteger(opened_round) || opened_round < 0) {
    throw new Error("SIM problem opened_round must be a non-negative integer");
  }
  if (!Array.isArray(attempts)) throw new Error("SIM problem attempts must be an array");
  return { id, name, opened_round, attempts: attempts.map(parseAttempt) };
}

/** Parses and validates a SIM document. Throws on any shape violation. */
export function parseSimMemory(value: unknown): SimMemory {
  if (!isRecord(value)) throw new Error("SIM memory must be an object");
  const { next_id, carried_from, aliases, problems } = value;
  if (typeof next_id !== "number" || !Number.isInteger(next_id) || next_id < 1) {
    throw new Error("SIM next_id must be a positive integer");
  }
  if (carried_from !== null && typeof carried_from !== "string") {
    throw new Error("SIM carried_from must be a string or null");
  }
  if (!isRecord(aliases)) throw new Error("SIM aliases must map strings to strings");
  const aliasMap: Record<string, string> = {};
  for (const [key, value] of Object.entries(aliases)) {
    if (typeof value !== "string") throw new Error("SIM aliases must map strings to strings");
    aliasMap[key] = value;
  }
  if (!Array.isArray(problems)) throw new Error("SIM problems must be an array");
  const parsed = problems.map(parseProblem);
  const ids = new Set<string>();
  for (const problem of parsed) {
    if (ids.has(problem.id)) throw new Error(`SIM problem id "${problem.id}" is used twice`);
    ids.add(problem.id);
  }
  return { next_id, carried_from, aliases: aliasMap, problems: parsed };
}

/** Parses a SIM JSON document. Throws on invalid JSON or an invalid shape. */
export function parseSimJson(text: string): SimMemory {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new Error("SIM document is not valid JSON");
  }
  return parseSimMemory(parsed);
}

/** Serializes a SIM document with stable formatting. */
export function serializeSim(sim: SimMemory): string {
  return `${JSON.stringify(sim, null, 2)}\n`;
}

/** An empty ledger for a new run, optionally carried from a named source run. */
export function emptySim(carriedFrom: string | null = null): SimMemory {
  return { next_id: 1, carried_from: carriedFrom, aliases: {}, problems: [] };
}

/** The id the next newly opened problem receives, such as "P1". */
export function nextProblemId(sim: SimMemory): string {
  return `P${sim.next_id}`;
}

/** Loads a SIM JSON file. Throws when the file is missing or invalid. */
export function loadSim(path: string): SimMemory {
  return parseSimJson(readFileSync(path, "utf8"));
}

/** Saves a SIM JSON file, creating or overwriting it. */
export function saveSim(path: string, sim: SimMemory): void {
  writeFileSync(path, serializeSim(sim), "utf8");
}
