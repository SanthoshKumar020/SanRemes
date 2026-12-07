// GET /api/calendar-agenda/today reads today's agenda from the Google
// Calendar connector and merges the locally recorded outcomes onto each
// event. POST /api/calendar-agenda/outcome { eventId, outcome, note? }
// records what happened to an event (done / interrupted / cancelled) in a
// local file. Nothing here writes to the calendar.
import { CalendarAgendaError, createCalendarAgenda, isAgendaOutcome, type AgendaOutcomeValue } from "../calendar-agenda.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface CalendarAgendaRouteDeps {
  agenda?: ReturnType<typeof createCalendarAgenda>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function createCalendarAgendaRoutes(deps: CalendarAgendaRouteDeps = {}): RouteHandler {
  const agenda = deps.agenda ?? createCalendarAgenda();
  return async ({ req, res, path, method, json, readBody }) => {
    if (path === "/api/calendar-agenda/today" && method === "GET") {
      try {
        const day = await agenda.today();
        return json(res, 200, day);
      } catch (error) {
        if (error instanceof CalendarAgendaError) return json(res, 502, { error: error.message });
        throw error;
      }
    }
    if (path === "/api/calendar-agenda/outcome" && method === "POST") {
      const body: unknown = await readBody(req, 4096);
      const record = isRecord(body) ? body : null;
      const eventId = typeof record?.eventId === "string" ? record.eventId : "";
      const outcome: unknown = record?.outcome;
      const note = typeof record?.note === "string" ? record.note : undefined;
      if (!eventId.trim() || !isAgendaOutcome(outcome)) {
        return json(res, 400, { error: "Send an event id and an outcome of done, interrupted or cancelled." });
      }
      const recorded = agenda.recordOutcome(eventId, outcome as AgendaOutcomeValue, note);
      if (!recorded) return json(res, 400, { error: "Send an event id and an outcome of done, interrupted or cancelled." });
      return json(res, 200, { outcome: recorded });
    }
    return PASS;
  };
}
