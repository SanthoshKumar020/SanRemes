import { describe, expect, it } from "vitest";
import { cronHealthOf, cronHealthSummary, scheduleBucket } from "./cron-health";
import type { Routine, RoutineRun } from "./routines";

const routine = (patch: Partial<Routine> = {}): Routine => ({
  id: "r1", name: "Morning brief", prompt: "Brief me", target: { kind: "chat", botId: "b1" },
  botId: "b1", runOn: "server", enabled: true,
  schedule: { type: "daily", time: "08:00", weekdays: [0, 1, 2, 3, 4, 5, 6] },
  durationMinutes: 30, nextRunAt: null, createdAt: 1000, updatedAt: 1000, ...patch,
} as Routine);

const run = (patch: Partial<RoutineRun> = {}): RoutineRun => ({
  id: "run1", routineId: "r1", routineName: "Morning brief", target: { kind: "chat", botId: "b1" },
  botId: "b1", runOn: "server", scheduledFor: 1000, status: "completed", manual: false,
  createdAt: 1000, finishedAt: 2000, ...patch,
} as RoutineRun);

describe("scheduleBucket", () => {
  it("calls a seven-day daily schedule daily and a subset weekly", () => {
    expect(scheduleBucket({ type: "daily", time: "08:00", weekdays: [0, 1, 2, 3, 4, 5, 6] })).toBe("daily");
    expect(scheduleBucket({ type: "daily", time: "08:00", weekdays: [1, 2, 3, 4, 5] })).toBe("weekly");
  });
  it("reads a cron line's day-of-month as monthly and weekday as weekly", () => {
    expect(scheduleBucket({ type: "cron", expression: "0 9 1 * *", timeZone: "UTC" })).toBe("monthly");
    expect(scheduleBucket({ type: "cron", expression: "0 9 * * 1", timeZone: "UTC" })).toBe("weekly");
    expect(scheduleBucket({ type: "cron", expression: "0 9 * * *", timeZone: "UTC" })).toBe("daily");
  });
  it("calls intervals, one-offs and limit resets other", () => {
    expect(scheduleBucket({ type: "interval", everyMinutes: 30, anchorAt: 1000 })).toBe("other");
    expect(scheduleBucket({ type: "once", at: 1000 })).toBe("other");
    expect(scheduleBucket({ type: "limit_reset", engine: "claude", repeat: "every_reset", at: 1000 })).toBe("other");
  });
});

describe("cronHealthOf", () => {
  it("counts consecutive failures until the last completed run", () => {
    const runs = [
      run({ id: "a", status: "failed", createdAt: 3000, finishedAt: 4000 }),
      run({ id: "b", status: "failed", createdAt: 2000, finishedAt: 2500 }),
      run({ id: "c", status: "completed", createdAt: 1000, finishedAt: 1500 }),
      run({ id: "d", status: "failed", createdAt: 500, finishedAt: 600 }),
    ];
    const [row] = cronHealthOf([routine()], runs);
    expect(row?.consecutiveFailures).toBe(2);
    expect(row?.lastStatus).toBe("failed");
    expect(row?.lastAt).toBe(4000);
  });
  it("lets a cancelled run neither count nor end the streak", () => {
    const runs = [
      run({ id: "a", status: "cancelled", createdAt: 3000, finishedAt: 4000 }),
      run({ id: "b", status: "failed", createdAt: 2000, finishedAt: 2500 }),
    ];
    expect(cronHealthOf([routine()], runs)[0]?.consecutiveFailures).toBe(1);
  });
  it("says no runs yet instead of inventing an outcome", () => {
    const [row] = cronHealthOf([routine()], []);
    expect(row?.lastStatus).toBeNull();
    expect(row?.lastAt).toBeNull();
    expect(row?.consecutiveFailures).toBe(0);
  });
  it("orders failing jobs first", () => {
    const rows = cronHealthOf(
      [routine({ id: "r1" }), routine({ id: "r2", name: "Weekly digest", schedule: { type: "daily", time: "08:00", weekdays: [1] } })],
      [run({ routineId: "r2", status: "failed", createdAt: 3000, finishedAt: 4000 })],
    );
    expect(rows.map((entry) => entry.routineId)).toEqual(["r2", "r1"]);
  });
});

describe("cronHealthSummary", () => {
  it("counts buckets, failing jobs and paused jobs", () => {
    const rows = cronHealthOf(
      [routine({ id: "r1" }), routine({ id: "r2", enabled: false, schedule: { type: "cron", expression: "0 9 1 * *", timeZone: "UTC" } })],
      [run({ routineId: "r1", status: "failed", createdAt: 3000, finishedAt: 4000 })],
    );
    expect(cronHealthSummary(rows)).toEqual({ daily: 1, weekly: 0, monthly: 1, other: 0, failing: 1, paused: 1 });
  });
});
