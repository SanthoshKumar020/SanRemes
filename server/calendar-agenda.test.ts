import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createCalendarAgenda, createConnectorAgendaReader, parseAgendaOutput } from "./calendar-agenda.ts";

const FIXTURE_AGENDA = JSON.stringify([
  {
    eventId: "evt-1",
    calendarId: "primary",
    summary: "Standup",
    event_starts_at: "2026-12-03T09:30:00+05:30",
    event_ends_at: "2026-12-03T10:00:00+05:30",
    status: "confirmed",
    attendees: [{ email: "priya@example.com" }],
  },
  {
    id: "evt-2",
    summary: "Focus block",
    start: { dateTime: "2026-12-03T14:00:00+05:30" },
    end: { dateTime: "2026-12-03T15:00:00+05:30" },
    status: "confirmed",
  },
  {
    id: "evt-3",
    summary: "Ship day",
    start: { date: "2026-12-03" },
    end: { date: "2026-12-04" },
    all_day: true,
    status: "confirmed",
  },
  { id: "evt-bad", summary: "No times here", status: "confirmed" },
]);

const FIXED_NOW = () => new Date("2026-12-03T08:00:00+05:30");

function localDateOf(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const FIXED_DATE = localDateOf(FIXED_NOW());

function fixtureReader() {
  return createConnectorAgendaReader({
    cli: "fixture-cli",
    exec: async (command, args) => {
      expect(command).toBe("fixture-cli");
      expect(args).toEqual(["calendar", "+agenda", "--today", "--format", "json"]);
      return { stdout: FIXTURE_AGENDA };
    },
  });
}

describe("calendar-agenda", () => {
  it("parses the connector's agenda output in its record shapes", () => {
    const events = parseAgendaOutput(FIXTURE_AGENDA);
    expect(events.map((event) => event.id)).toEqual(["evt-1", "evt-2", "evt-3"]);
    expect(events[0]).toMatchObject({
      title: "Standup",
      startUtc: "2026-12-03T04:00:00.000Z",
      endUtc: "2026-12-03T04:30:00.000Z",
      allDay: false,
      attendees: ["priya@example.com"],
    });
    expect(events[2]).toMatchObject({ title: "Ship day", allDay: true });
  });

  it("accepts a wrapped events list", () => {
    expect(parseAgendaOutput(JSON.stringify({ events: JSON.parse(FIXTURE_AGENDA).slice(0, 1) })).length).toBe(1);
  });

  it("refuses output it cannot read, with plain words", () => {
    expect(() => parseAgendaOutput("not json")).toThrow("Google Calendar returned a reply the agenda could not read.");
  });

  it("reads today through the connector CLI, never a live calendar", async () => {
    const dir = mkdtempSync(join(tmpdir(), "agenda-"));
    const agenda = createCalendarAgenda({ reader: fixtureReader(), dataDir: dir, now: FIXED_NOW });
    const day = await agenda.today();
    expect(day.date).toBe(FIXED_DATE);
    expect(day.events.map((event) => event.title)).toEqual(["Standup", "Focus block", "Ship day"]);
    expect(day.events.every((event) => event.outcome === null)).toBe(true);
  });

  it("records outcomes locally and merges them onto the day", async () => {
    const dir = mkdtempSync(join(tmpdir(), "agenda-"));
    const agenda = createCalendarAgenda({ reader: fixtureReader(), dataDir: dir, now: FIXED_NOW });
    const recorded = agenda.recordOutcome("evt-1", "done");
    expect(recorded).toMatchObject({ eventId: "evt-1", date: FIXED_DATE, outcome: "done" });
    const day = await agenda.today();
    expect(day.events[0]).toMatchObject({ outcome: "done", outcomeNote: null });
    expect(day.events[1]?.outcome).toBeNull();
    const stored = JSON.parse(readFileSync(join(dir, "calendar-agenda-outcomes.json"), "utf8")) as { outcomes: unknown[] };
    expect(stored.outcomes).toHaveLength(1);
  });

  it("re-recording an outcome replaces the old one for the day", async () => {
    const dir = mkdtempSync(join(tmpdir(), "agenda-"));
    const agenda = createCalendarAgenda({ reader: fixtureReader(), dataDir: dir, now: FIXED_NOW });
    agenda.recordOutcome("evt-1", "interrupted", "Called away mid-standup");
    agenda.recordOutcome("evt-1", "cancelled");
    const day = await agenda.today();
    expect(day.events[0]).toMatchObject({ outcome: "cancelled", outcomeNote: null });
    expect(agenda.outcomes()).toHaveLength(1);
  });

  it("refuses an empty event id or an unknown outcome", () => {
    const dir = mkdtempSync(join(tmpdir(), "agenda-"));
    const agenda = createCalendarAgenda({ reader: fixtureReader(), dataDir: dir, now: FIXED_NOW });
    expect(agenda.recordOutcome("  ", "done")).toBeNull();
    expect(agenda.recordOutcome("evt-1", "rescheduled" as never)).toBeNull();
    expect(agenda.outcomes()).toEqual([]);
  });

  it("reports a failed connector read in plain words", async () => {
    const dir = mkdtempSync(join(tmpdir(), "agenda-"));
    const agenda = createCalendarAgenda({
      reader: createConnectorAgendaReader({ cli: "fixture-cli", exec: async () => { throw new Error("spawn ENOENT"); } }),
      dataDir: dir,
      now: FIXED_NOW,
    });
    await expect(agenda.today()).rejects.toThrow("Google Calendar could not be reached.");
  });
});
