import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { Routine, RoutineRun } from "@/lib/routines";

const { CronHealthPanel } = await import("./CronHealthPanel");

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

describe("CronHealthPanel", () => {
  it("groups jobs by schedule and shows the last outcome", () => {
    setLocale("en");
    const html = renderToStaticMarkup(createElement(CronHealthPanel, {
      routines: [routine(), routine({ id: "r2", name: "Monthly report", schedule: { type: "cron", expression: "0 9 1 * *", timeZone: "UTC" } })],
      runs: [run(), run({ id: "run2", routineId: "r2", status: "failed", createdAt: 3000, finishedAt: 4000 })],
    }));
    expect(html).toContain("Morning brief");
    expect(html).toContain("Daily");
    expect(html).toContain("Monthly report");
    expect(html).toContain("Monthly");
    expect(html).toContain("Failed");
    expect(html).toContain("1 failed in a row");
    expect(html).toContain("1 daily · 0 weekly · 1 monthly");
  });

  it("says no runs yet for a job that never ran", () => {
    setLocale("en");
    const html = renderToStaticMarkup(createElement(CronHealthPanel, { routines: [routine()], runs: [] }));
    expect(html).toContain("No runs yet");
  });

  it("says so when there are no scheduled jobs", () => {
    setLocale("en");
    const html = renderToStaticMarkup(createElement(CronHealthPanel, { routines: [], runs: [] }));
    expect(html).toContain("No scheduled jobs yet.");
  });
});
