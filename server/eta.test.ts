import { describe, expect, it } from "vitest";
import { estimateRange, remainingRange, routineDurations, routineRunDurationMs, taskDurations } from "./eta.ts";
import type { Task } from "../shared/tasks.ts";
import type { RoutineRun } from "./routines.ts";

type RunPatch = Partial<Pick<RoutineRun, "routineId" | "status" | "workedMs" | "createdAt" | "finishedAt">>;
const run = (patch: RunPatch = {}): Pick<RoutineRun, "routineId" | "status" | "workedMs" | "createdAt" | "finishedAt"> => ({
  routineId: "r1", status: "completed", workedMs: undefined, createdAt: 1000, finishedAt: undefined, ...patch,
});

describe("routineRunDurationMs", () => {
  it("prefers counted running time over wall time", () => {
    expect(routineRunDurationMs(run({ workedMs: 5000, finishedAt: 9000 }))).toBe(5000);
  });
  it("falls back to wall time when no running time was recorded", () => {
    expect(routineRunDurationMs(run({ finishedAt: 4000 }))).toBe(3000);
  });
  it("ignores runs that never ended", () => {
    expect(routineRunDurationMs(run({ status: "running", workedMs: 5000 }))).toBeNull();
    expect(routineRunDurationMs(run({ status: "missed", finishedAt: 4000 }))).toBeNull();
  });
  it("ignores runs with no finish time at all", () => {
    expect(routineRunDurationMs(run({}))).toBeNull();
  });
});

describe("routineDurations", () => {
  it("keeps only the named routine's ended runs", () => {
    const runs = [
      run({ workedMs: 1000 }),
      run({ routineId: "r2", workedMs: 2000 }),
      run({ status: "running", workedMs: 3000 }),
    ];
    expect(routineDurations(runs, "r1")).toEqual([1000]);
  });
});

describe("taskDurations", () => {
  const task = (history: Array<{ at: number; result: string }>): Pick<Task, "history"> => ({
    history: history.map((entry) => ({ ...entry, botId: "b1" })),
  });
  it("pairs each start with the finish after it", () => {
    expect(taskDurations(task([
      { at: 1000, result: "claimed" },
      { at: 2000, result: "started" },
      { at: 9000, result: "completed" },
      { at: 12000, result: "started" },
      { at: 20000, result: "out of tokens" },
    ]))).toEqual([7000, 8000]);
  });
  it("skips a start whose next entry is a lock expiry, not a finish", () => {
    expect(taskDurations(task([
      { at: 2000, result: "started" },
      { at: 9000, result: "lock expired" },
      { at: 10000, result: "started" },
      { at: 15000, result: "completed" },
    ]))).toEqual([5000]);
  });
  it("returns nothing when no attempt ever finished", () => {
    expect(taskDurations(task([{ at: 2000, result: "started" }]))).toEqual([]);
  });
});

describe("estimateRange", () => {
  it("says nothing with no history", () => {
    expect(estimateRange([])).toBeNull();
  });
  it("spreads min to max with too few samples to quarter", () => {
    expect(estimateRange([4000, 8000])).toEqual({ sampleCount: 2, lowMs: 4000, highMs: 8000, medianMs: 6000 });
  });
  it("quarters with enough samples", () => {
    const range = estimateRange([1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000]);
    expect(range?.sampleCount).toBe(8);
    expect(range?.lowMs).toBe(2750);
    expect(range?.highMs).toBe(6250);
    expect(range?.medianMs).toBe(4500);
  });
});

describe("remainingRange", () => {
  it("subtracts time already spent and never goes below zero", () => {
    const remaining = remainingRange([4000, 8000], 10000, 15000);
    expect(remaining?.lowRemainingMs).toBe(0);
    expect(remaining?.highRemainingMs).toBe(3000);
    expect(remaining?.overdue).toBe(false);
  });
  it("flags a run past its high end as overdue", () => {
    expect(remainingRange([4000, 8000], 10000, 20000)?.overdue).toBe(true);
  });
  it("says nothing with no history", () => {
    expect(remainingRange([], 10000, 11000)).toBeNull();
  });
});
