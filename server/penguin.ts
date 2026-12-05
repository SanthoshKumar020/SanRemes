// Penguin: deterministic IANA timezone conversions and whole-meeting overlap
// windows. No model, no guessing: every conversion goes through the IANA
// database via Intl, and a wall time that falls in a DST gap or fold is
// flagged instead of silently resolved to one side.
export interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export type WallResolution =
  | { status: "ok"; utc: Date }
  | { status: "gap" }
  | { status: "ambiguous"; utc: Date; utcLater: Date };

export interface AttendeeWindow {
  name: string;
  zone: string;
  startHour: number;
  endHour: number;
}

export interface OverlapWindow {
  startUtc: Date;
  endUtc: Date;
  minutes: number;
}

export interface OverlapFlag {
  attendee: string;
  wall: WallTime;
  status: "gap" | "ambiguous";
}

export interface OverlapResult {
  date: string;
  overlap: OverlapWindow | null;
  local: { attendee: string; zone: string; startUtc: Date; endUtc: Date }[];
  flags: OverlapFlag[];
}

const MS_PER_HOUR = 3_600_000;

function partsOf(date: Date, zone: string): WallTime {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date);
  const get = (type: string): number => Number(parts.find((part) => part.type === type)?.value ?? 0);
  let hour = get("hour");
  let day = get("day");
  let month = get("month");
  let year = get("year");
  if (hour === 24) {
    hour = 0;
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    year = next.getUTCFullYear();
    month = next.getUTCMonth() + 1;
    day = next.getUTCDate();
  }
  return { year, month, day, hour, minute: get("minute") };
}

function wallToMs(wall: WallTime): number {
  return Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
}

function sameWall(a: WallTime, b: WallTime): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day && a.hour === b.hour && a.minute === b.minute;
}

/** True when Intl accepts the zone; an unknown zone throws RangeError. */
export function isValidZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The zone's offset from UTC in minutes at this instant. */
export function offsetMinutesAt(instant: Date, zone: string): number {
  return Math.round((wallToMs(partsOf(instant, zone)) - instant.getTime()) / 60_000);
}

/** The wall time an instant shows in a zone, plus that zone's offset there. */
export function formatInZone(instant: Date, zone: string): { wall: WallTime; offsetMinutes: number } {
  return { wall: partsOf(instant, zone), offsetMinutes: offsetMinutesAt(instant, zone) };
}

/**
 * Resolve a wall time in a zone to UTC. A gap (spring forward) has no UTC
 * instant; a fold (fall back) has two, returned earliest first.
 */
export function zonedTimeToUtc(zone: string, wall: WallTime): WallResolution {
  const wallMs = wallToMs(wall);
  const nearby = new Set<number>();
  for (let hours = -15; hours <= 15; hours += 1) {
    nearby.add(offsetMinutesAt(new Date(wallMs + hours * MS_PER_HOUR), zone));
  }
  const matches = [...nearby]
    .map((offset) => new Date(wallMs - offset * 60_000))
    .filter((candidate) => sameWall(partsOf(candidate, zone), wall))
    .sort((a, b) => a.getTime() - b.getTime());
  if (matches.length === 0) return { status: "gap" };
  if (matches.length === 1) return { status: "ok", utc: matches[0]! };
  return { status: "ambiguous", utc: matches[0]!, utcLater: matches[1]! };
}

/** Render one instant as a wall time in each zone. */
export function convertInstant(instant: Date, zones: string[]): { zone: string; wall: WallTime; offsetMinutes: number }[] {
  return zones.map((zone) => ({ zone, ...formatInZone(instant, zone) }));
}

function parseDate(date: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

/**
 * The window every attendee's work hours share on one date, in UTC, with
 * each attendee's window beside it. Hours are local whole hours, start
 * before end, both inside the day; a window that cannot be placed (DST gap)
 * or places twice (DST fold) is flagged and left out of the intersection.
 */
export function meetingOverlap(date: string, attendees: AttendeeWindow[]): OverlapResult {
  const parsed = parseDate(date);
  const flags: OverlapFlag[] = [];
  const local: OverlapResult["local"] = [];
  if (!parsed) return { date, overlap: null, local, flags };
  let start = -Infinity;
  let end = Infinity;
  for (const attendee of attendees) {
    if (!isValidZone(attendee.zone) || attendee.startHour < 0 || attendee.endHour > 24 || attendee.startHour >= attendee.endHour) {
      flags.push({ attendee: attendee.name, wall: { ...parsed, hour: attendee.startHour, minute: 0 }, status: "gap" });
      continue;
    }
    const startWall: WallTime = { ...parsed, hour: attendee.startHour, minute: 0 };
    const endWall: WallTime = { ...parsed, hour: attendee.endHour, minute: 0 };
    const startResolved = zonedTimeToUtc(attendee.zone, startWall);
    const endResolved = zonedTimeToUtc(attendee.zone, endWall);
    if (startResolved.status !== "ok") {
      flags.push({ attendee: attendee.name, wall: startWall, status: startResolved.status });
      continue;
    }
    if (endResolved.status !== "ok") {
      flags.push({ attendee: attendee.name, wall: endWall, status: endResolved.status });
      continue;
    }
    local.push({ attendee: attendee.name, zone: attendee.zone, startUtc: startResolved.utc, endUtc: endResolved.utc });
    start = Math.max(start, startResolved.utc.getTime());
    end = Math.min(end, endResolved.utc.getTime());
  }
  if (local.length === 0 || flags.length > 0 || start >= end) return { date, overlap: null, local, flags };
  return {
    date,
    overlap: { startUtc: new Date(start), endUtc: new Date(end), minutes: Math.round((end - start) / 60_000) },
    local,
    flags,
  };
}
