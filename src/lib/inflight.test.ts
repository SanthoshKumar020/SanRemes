import { describe, expect, it } from "vitest";

import { failedTasks, pausedRoutines, problemRuns, stalledRows, STALLED_AFTER_MS } from "./inflight";
import type { RunningTaskRow } from "./running-tasks";
import type { Routine, RoutineRun } from "./routines";
import type { Task } from "../../shared/tasks";

const NOW = 1_700_000_000_000;

function row(overrides: Partial<RunningTaskRow> & { id: string }): RunningTaskRow {
  return { kind: "turn", botId: "bot-1", botName: null, state: "waiting", title: "Wait", startedAt: NOW, ...overrides };
}

function run(overrides: Partial<RoutineRun> & { id: string }): RoutineRun {
  return {
    routineId: "routine-1",
    routineName: "Morning brief",
    target: "bot",
    botId: "bot-1",
    runOn: "sanremes",
    scheduledFor: NOW,
    status: "completed",
    manual: false,
    createdAt: NOW,
    ...overrides,
  };
}

describe("inflight", () => {
  it("calls a waiting row stalled past the window, and never a running one", () => {
    const stalled = stalledRows([
      row({ id: "old", startedAt: NOW - STALLED_AFTER_MS - 1 }),
      row({ id: "fresh", startedAt: NOW - 1_000 }),
      row({ id: "running", state: "running", startedAt: NOW - STALLED_AFTER_MS - 1 }),
    ], NOW);
    expect(stalled.map((item) => item.id)).toEqual(["old"]);
  });

  it("counts failed and missed runs, plus runs stopped on the person", () => {
    const problems = problemRuns([
      run({ id: "failed", status: "failed" }),
      run({ id: "missed", status: "missed" }),
      run({ id: "needs-input", status: "waiting", goalStatus: "needs-input" }),
      run({ id: "paused-goal", status: "waiting", goalStatus: "paused" }),
      run({ id: "ok", status: "completed" }),
      run({ id: "queued", status: "queued" }),
    ]);
    expect(problems.map((item) => item.id)).toEqual(["failed", "missed", "needs-input", "paused-goal"]);
  });

  it("lists routines switched off", () => {
    const paused = pausedRoutines([
      { id: "off", name: "Off", enabled: false } as Routine,
      { id: "on", name: "On", enabled: true } as Routine,
    ]);
    expect(paused.map((item) => item.id)).toEqual(["off"]);
  });

  it("lists failed tasks newest first", () => {
    const tasks = failedTasks([
      { id: "old", state: "failed", createdAt: NOW - 60_000 } as Task,
      { id: "new", state: "failed", createdAt: NOW } as Task,
      { id: "done", state: "done", createdAt: NOW } as Task,
    ]);
    expect(tasks.map((item) => item.id)).toEqual(["new", "old"]);
  });
});
