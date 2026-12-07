// calendar-agenda: today's agenda from the existing Google Calendar
// connector, plus what actually happened to each planned event. The
// calendar is read-only here: the module shells out to the connector's own
// CLI (`hatch_gws_cli calendar +agenda --today --format json`) and never
// calls insert, patch or delete. Outcomes (done / interrupted / cancelled)
// are recorded in a local file under the data directory, never written
// back to the calendar.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

export const CALENDAR_AGENDA_FILE = "calendar-agenda-outcomes.json";
export const CALENDAR_AGENDA_CLI = "/opt/hatch/bin/hatch_gws_cli";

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

export interface AgendaOutcome {
  eventId: string;
  date: string;
  outcome: AgendaOutcomeValue;
  note: string | null;
  recordedAt: number;
}

export interface AgendaDay {
  date: string;
  events: AgendaEvent[];
}

export class CalendarAgendaError extends Error {}

export interface AgendaReader {
  readToday(): Promise<Omit<AgendaEvent, "outcome" | "outcomeNote">[]>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString();
}

function eventFromRecord(record: Record<string, unknown>, index: number): Omit<AgendaEvent, "outcome" | "outcomeNote"> | null {
  const startRaw = record.event_starts_at ?? record.start ?? record.startTime;
  const endRaw = record.event_ends_at ?? record.end ?? record.endTime;
  const start = isRecord(startRaw) ? asDate(startRaw.dateTime ?? startRaw.date) : asDate(startRaw);
  const end = isRecord(endRaw) ? asDate(endRaw.dateTime ?? endRaw.date) : asDate(endRaw);
  const allDay = record.all_day === true || (isRecord(startRaw) && typeof startRaw.date === "string") || (isRecord(endRaw) && typeof endRaw.date === "string");
  if (!start || !end) return null;
  const attendees = Array.isArray(record.attendees)
    ? record.attendees.map((attendee) => (isRecord(attendee) ? asString(attendee.email ?? attendee.name) : asString(attendee))).filter(Boolean)
    : [];
  return {
    id: asString(record.eventId ?? record.id) || `agenda-${index}`,
    calendarId: asString(record.calendarId ?? record.calendar ?? "primary"),
    title: asString(record.summary ?? record.title) || "Untitled event",
    startUtc: start,
    endUtc: end,
    allDay,
    status: asString(record.status) || "confirmed",
    attendees,
  };
}

/** The events in one `+agenda --format json` output, whatever its wrapper. */
export function parseAgendaOutput(stdout: string): Omit<AgendaEvent, "outcome" | "outcomeNote">[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new CalendarAgendaError("Google Calendar returned a reply the agenda could not read.");
  }
  const list = Array.isArray(parsed) ? parsed : isRecord(parsed) ? parsed.events ?? parsed.items ?? [] : [];
  if (!Array.isArray(list)) throw new CalendarAgendaError("Google Calendar returned a reply the agenda could not read.");
  return list
    .map((entry, index) => (isRecord(entry) ? eventFromRecord(entry, index) : null))
    .filter((event): event is Omit<AgendaEvent, "outcome" | "outcomeNote"> => event !== null);
}

const execFileAsync = promisify(execFile);

function defaultExec(command: string, args: string[]): Promise<{ stdout: string }> {
  return execFileAsync(command, args, { timeout: 30_000 });
}

/**
 * A reader over the existing Google Calendar connector CLI. The CLI reads
 * the user's connected calendars; this module passes it no credentials
 * and asks it for today only, in JSON.
 */
export function createConnectorAgendaReader(deps: {
  cli?: string;
  exec?: (command: string, args: string[]) => Promise<{ stdout: string }>;
} = {}): AgendaReader {
  const cli = deps.cli ?? CALENDAR_AGENDA_CLI;
  const exec = deps.exec ?? defaultExec;
  return {
    async readToday() {
      let out: { stdout: string };
      try {
        out = await exec(cli, ["calendar", "+agenda", "--today", "--format", "json"]);
      } catch {
        throw new CalendarAgendaError("Google Calendar could not be reached. Check the connection and try again.");
      }
      return parseAgendaOutput(out.stdout);
    },
  };
}

function outcomesPath(dataDir: string): string {
  return join(dataDir, CALENDAR_AGENDA_FILE);
}

function readOutcomes(dataDir: string): AgendaOutcome[] {
  const path = outcomesPath(dataDir);
  if (!existsSync(path)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!isRecord(parsed) || !Array.isArray(parsed.outcomes)) return [];
    return parsed.outcomes.filter((entry): entry is AgendaOutcome => isRecord(entry) && typeof entry.eventId === "string" && typeof entry.date === "string");
  } catch {
    return [];
  }
}

function writeOutcomes(dataDir: string, outcomes: AgendaOutcome[]): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  writeFileAtomic(outcomesPath(dataDir), `${JSON.stringify({ version: 1, outcomes }, null, 2)}\n`, { mode: 0o600 });
}

const OUTCOMES = ["done", "interrupted", "cancelled"] as const;

export function isAgendaOutcome(value: unknown): value is AgendaOutcomeValue {
  return typeof value === "string" && (OUTCOMES as readonly string[]).includes(value);
}

function localDate(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export interface CalendarAgendaOptions {
  reader?: AgendaReader;
  dataDir?: string;
  now?: () => Date;
}

/** Today's agenda with locally recorded outcomes merged onto each event. */
export function createCalendarAgenda(options: CalendarAgendaOptions = {}): {
  today(): Promise<AgendaDay>;
  recordOutcome(eventId: string, outcome: AgendaOutcomeValue, note?: string): AgendaOutcome | null;
  outcomes(): AgendaOutcome[];
} {
  const reader = options.reader ?? createConnectorAgendaReader();
  const dataDir = options.dataDir ?? DATA_DIR;
  const now = options.now ?? (() => new Date());
  return {
    async today() {
      const date = localDate(now());
      const events = await reader.readToday();
      const outcomes = readOutcomes(dataDir).filter((entry) => entry.date === date);
      return {
        date,
        events: events.map((event) => {
          const outcome = outcomes.find((entry) => entry.eventId === event.id);
          return { ...event, outcome: outcome?.outcome ?? null, outcomeNote: outcome?.note ?? null };
        }),
      };
    },
    recordOutcome(eventId, outcome, note) {
      const cleanId = eventId.trim();
      if (!cleanId || !isAgendaOutcome(outcome)) return null;
      const entry: AgendaOutcome = {
        eventId: cleanId,
        date: localDate(now()),
        outcome,
        note: note?.trim() ? note.trim().slice(0, 500) : null,
        recordedAt: now().getTime(),
      };
      const rest = readOutcomes(dataDir).filter((existing) => !(existing.eventId === cleanId && existing.date === entry.date));
      writeOutcomes(dataDir, [entry, ...rest].slice(0, 500));
      return entry;
    },
    outcomes() {
      return readOutcomes(dataDir);
    },
  };
}
