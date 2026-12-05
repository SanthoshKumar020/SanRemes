// Honest finish-time ranges for agent work, from run history only. A range
// comes from real durations: routine runs carry worked time, and a ticketed
// task's history pairs each "started" entry with the finish entry after it.
// With no durations there is no range: the caller says "no history yet"
// instead of inventing a number. Ranges are quartiles, never point estimates.
import type { Task } from "../shared/tasks.ts";
import type { RoutineRun } from "./routines.ts";

export interface EtaRange {
  sampleCount: number;
  lowMs: number;
  highMs: number;
  medianMs: number;
}

export interface RemainingEta extends EtaRange {
  lowRemainingMs: number;
  highRemainingMs: number;
  overdue: boolean;
}

const ENDED_RUN = new Set(["completed", "failed"]);
const SYSTEM_RESULTS = new Set(["claimed", "started", "lock expired", "requeued", "interrupted by restart"]);

/** The work a finished routine run took: its counted running time when
 * recorded, else wall time between its creation and its finish. */
export function routineRunDurationMs(run: Pick<RoutineRun, "status" | "workedMs" | "createdAt" | "finishedAt">): number | null {
  if (!ENDED_RUN.has(run.status)) return null;
  if (typeof run.workedMs === "number" && run.workedMs > 0) return run.workedMs;
  if (typeof run.finishedAt === "number" && run.finishedAt > run.createdAt) return run.finishedAt - run.createdAt;
  return null;
}

/** Durations of one routine's ended runs, oldest first. */
export function routineDurations(runs: readonly Pick<RoutineRun, "routineId" | "status" | "workedMs" | "createdAt" | "finishedAt">[], routineId: string): number[] {
  return runs
    .filter((run) => run.routineId === routineId)
    .map(routineRunDurationMs)
    .filter((ms): ms is number => ms !== null);
}

/** Durations of one task's attempts: each "started" history entry paired
 * with the entry right after it, when that entry is a finish. A lock that
 * expired or a restart interruption after a start is not a finish, so that
 * attempt yields no duration. */
export function taskDurations(task: Pick<Task, "history">): number[] {
  const durations: number[] = [];
  for (let i = 0; i < task.history.length; i += 1) {
    if (task.history[i]!.result !== "started") continue;
    const next = task.history[i + 1];
    if (next && !SYSTEM_RESULTS.has(next.result)) durations.push(next.at - task.history[i]!.at);
  }
  return durations.filter((ms) => ms > 0);
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 1) return sorted[0]!;
  const at = p * (sorted.length - 1);
  const low = Math.floor(at);
  const high = Math.ceil(at);
  return low === high ? sorted[low]! : sorted[low]! + (sorted[high]! - sorted[low]!) * (at - low);
}

/** The interquartile range of the durations, or the min-max spread when
 * there are too few to quarter. Null when there is no history at all. */
export function estimateRange(durations: readonly number[]): EtaRange | null {
  const samples = durations.filter((ms) => Number.isFinite(ms) && ms > 0).sort((a, b) => a - b);
  if (samples.length === 0) return null;
  if (samples.length < 4) {
    return { sampleCount: samples.length, lowMs: samples[0]!, highMs: samples[samples.length - 1]!, medianMs: percentile(samples, 0.5) };
  }
  return { sampleCount: samples.length, lowMs: Math.round(percentile(samples, 0.25)), highMs: Math.round(percentile(samples, 0.75)), medianMs: Math.round(percentile(samples, 0.5)) };
}

/** How much longer a run started at `startedAt` is likely to take, from the
 * same durations: the range minus the time already spent, never below zero.
 * Null when there is no history to range from. */
export function remainingRange(durations: readonly number[], startedAt: number, now: number = Date.now()): RemainingEta | null {
  const range = estimateRange(durations);
  if (!range) return null;
  const elapsed = Math.max(0, now - startedAt);
  const lowRemainingMs = Math.max(0, range.lowMs - elapsed);
  const highRemainingMs = Math.max(0, range.highMs - elapsed);
  return { ...range, lowRemainingMs, highRemainingMs, overdue: elapsed > range.highMs };
}
