import { describe, expect, it } from "vitest";
import type { api } from "@/state/store";

import { agendaTimeLabel, fetchAgendaDay, type AgendaDay, type AgendaEvent } from "./calendar-agenda.ts";

const timed: AgendaEvent = {
  id: "evt-1",
  calendarId: "primary",
  title: "Standup",
  startUtc: "2026-12-03T04:00:00.000Z",
  endUtc: "2026-12-03T04:30:00.000Z",
  allDay: false,
  status: "confirmed",
  attendees: [],
  outcome: null,
  outcomeNote: null,
};

describe("calendar-agenda lib", () => {
  it("labels an all-day event as all day", () => {
    expect(agendaTimeLabel({ ...timed, allDay: true })).toBe("All day");
  });

  it("labels a timed event with its local start time", () => {
    expect(agendaTimeLabel(timed)).toContain("4:00");
  });

  it("refuses a malformed agenda reply instead of crashing the view", async () => {
    await expect(fetchAgendaDay((async () => ({ date: "2026-12-03" }) as unknown as AgendaDay) as unknown as typeof api)).rejects.toThrow(
      "Google Calendar returned a reply the agenda could not read.",
    );
    await expect(fetchAgendaDay((async () => ({ date: "2026-12-03", events: [] }) as AgendaDay) as unknown as typeof api)).resolves.toEqual({
      date: "2026-12-03",
      events: [],
    });
  });
});
