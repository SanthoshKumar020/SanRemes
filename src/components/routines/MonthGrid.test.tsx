import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Routine, RoutineRun } from "@/lib/routines";
import type { CalendarCall } from "@/lib/calendar-calls";
import type { BotApartFromTurns } from "@/state/apart-from-turns";
import { MonthGrid } from "./MonthGrid";
import type { CalendarEventItem } from "../RoutineCalendarPage";

const bot = { id: "scout", name: "Scout", color: "teal" } as unknown as BotApartFromTurns;
const routine: Routine = {
  id: "brief", name: "Morning brief", prompt: "Report progress", target: "bot", botId: "scout", runOn: "sanremes", enabled: true,
  schedule: { type: "interval", everyMinutes: 60, anchorAt: 1 }, durationMinutes: 30, nextRunAt: 3_600_000, createdAt: 1, updatedAt: 1,
};
const runAt = (id: string, at: number, status: RoutineRun["status"] = "completed", name = routine.name): RoutineRun =>
  ({ id, routineId: routine.id, routineName: name, target: "bot", botId: routine.botId, runOn: "sanremes", scheduledFor: at, createdAt: at, status, manual: false });
const itemAt = (id: string, at: number, run: RoutineRun | null = null): CalendarEventItem =>
  ({ kind: "routine", id, at, durationMinutes: 30, routine, run });
const call: CalendarCall = { id: "call", name: "Weekly sync", description: "", botIds: ["scout"], schedule: { type: "once", at: new Date(2026, 11, 12, 15, 0).getTime() }, durationMinutes: 30, attachments: [], nextRunAt: null, createdAt: 1, updatedAt: 1 };

function grid(items: CalendarEventItem[]) {
  return renderToStaticMarkup(createElement(MonthGrid, {
    anchor: new Date(2026, 11, 1).getTime(), items, bots: [bot], groups: [],
    onOpen: vi.fn(), onSelectDay: vi.fn(),
  }));
}

afterEach(() => vi.useRealTimers());

describe("month grid", () => {
  it("shows each day's events as chips and folds the rest behind a count", () => {
    const day = new Date(2026, 11, 5, 9, 0).getTime();
    const items = [
      itemAt("a", day, runAt("r1", day, "completed", "Morning brief")),
      itemAt("b", day + 60_000, null),
      itemAt("c", day + 120_000, null),
      itemAt("d", day + 180_000, null),
    ];
    const markup = grid(items);
    expect(markup).toContain("Morning brief");
    expect(markup).toContain("+1 more");
    expect(markup).not.toContain("+2 more");
  });

  it("marks a failed run as needing attention and a completed run as working", () => {
    const failed = new Date(2026, 11, 8, 9, 0).getTime();
    const done = new Date(2026, 11, 9, 9, 0).getTime();
    const markup = grid([itemAt("f", failed, runAt("r2", failed, "failed")), itemAt("g", done, runAt("r3", done))]);
    expect(markup).toContain('data-event-status="needs-you"');
    expect(markup).toContain('data-event-status="working"');
  });

  it("shows calls beside routines and the days around the month", () => {
    const markup = grid([{ kind: "call", id: "c1", at: call.schedule.type === "once" ? call.schedule.at : 0, durationMinutes: 30, call }]);
    expect(markup).toContain("Weekly sync");
    expect(markup).toContain(">30<");
    expect(markup).toContain(">31<");
  });

  it("highlights today", () => {
    vi.useFakeTimers().setSystemTime(new Date(2026, 11, 5, 12, 0));
    const markup = grid([]);
    expect(markup).toContain("bg-accent text-accent-ink");
  });
});
