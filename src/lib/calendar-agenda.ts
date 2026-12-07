import { api } from "@/state/store";

export type AgendaOutcomeValue = "done" | "interrupted" | "cancelled";

export interface AgendaEvent {
  id: string;
  calendarId: string;
  title: string;
  startUtc: string;
  endUtc: string;
  allDay: boolean;
  status: string;
  attendees: string[];
  outcome: AgendaOutcomeValue | null;
  outcomeNote: string | null;
}

export interface AgendaDay {
  date: string;
  events: AgendaEvent[];
}

export async function fetchAgendaDay(request: typeof api = api): Promise<AgendaDay> {
  const day = await request<AgendaDay>("/api/calendar-agenda/today");
  if (!day || typeof day !== "object" || !Array.isArray(day.events)) {
    throw new Error("Google Calendar returned a reply the agenda could not read.");
  }
  return day;
}

export async function recordAgendaOutcome(
  eventId: string,
  outcome: AgendaOutcomeValue,
  request: typeof api = api,
): Promise<void> {
  await request("/api/calendar-agenda/outcome", {
    method: "POST",
    body: JSON.stringify({ eventId, outcome }),
  });
}

/** A short local time ("9:30 AM") for an event start, or the all-day mark. */
export function agendaTimeLabel(event: AgendaEvent): string {
  if (event.allDay) return "All day";
  return new Date(event.startUtc).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
