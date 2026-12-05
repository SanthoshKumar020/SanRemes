import { describe, expect, it } from "vitest";

import { convertInstant, formatInZone, isValidZone, meetingOverlap, offsetMinutesAt, zonedTimeToUtc } from "./penguin.ts";

describe("penguin", () => {
  it("converts an instant between zones without DST in either", () => {
    const instant = new Date("2026-12-03T09:00:00Z");
    const rendered = convertInstant(instant, ["Asia/Kolkata", "UTC"]);
    expect(rendered[0]?.wall).toEqual({ year: 2026, month: 12, day: 3, hour: 14, minute: 30 });
    expect(rendered[0]?.offsetMinutes).toBe(330);
    expect(rendered[1]?.wall).toEqual({ year: 2026, month: 12, day: 3, hour: 9, minute: 0 });
  });

  it("reads a New York offset that follows DST", () => {
    expect(offsetMinutesAt(new Date("2026-01-15T12:00:00Z"), "America/New_York")).toBe(-300);
    expect(offsetMinutesAt(new Date("2026-07-15T12:00:00Z"), "America/New_York")).toBe(-240);
  });

  it("rejects an unknown zone instead of guessing", () => {
    expect(isValidZone("Mars/Olympus")).toBe(false);
    expect(isValidZone("Asia/Kolkata")).toBe(true);
  });

  it("flags the spring-forward gap instead of resolving it", () => {
    const resolved = zonedTimeToUtc("America/New_York", { year: 2026, month: 3, day: 8, hour: 2, minute: 30 });
    expect(resolved.status).toBe("gap");
  });

  it("flags the fall-back fold with both instants, earliest first", () => {
    const resolved = zonedTimeToUtc("America/New_York", { year: 2026, month: 11, day: 1, hour: 1, minute: 30 });
    expect(resolved.status).toBe("ambiguous");
    if (resolved.status === "ambiguous") {
      expect(resolved.utc.toISOString()).toBe("2026-11-01T05:30:00.000Z");
      expect(resolved.utcLater.toISOString()).toBe("2026-11-01T06:30:00.000Z");
    }
  });

  it("resolves an ordinary wall time to the one UTC instant", () => {
    const resolved = zonedTimeToUtc("Asia/Kolkata", { year: 2026, month: 12, day: 3, hour: 14, minute: 30 });
    expect(resolved.status).toBe("ok");
    if (resolved.status === "ok") expect(resolved.utc.toISOString()).toBe("2026-12-03T09:00:00.000Z");
  });

  it("finds the overlap of a Kolkata day and an early New York day", () => {
    const result = meetingOverlap("2026-12-03", [
      { name: "Santhoshkumar", zone: "Asia/Kolkata", startHour: 9, endHour: 17 },
      { name: "Priya", zone: "America/New_York", startHour: 6, endHour: 17 },
    ]);
    expect(result.overlap?.startUtc.toISOString()).toBe("2026-12-03T11:00:00.000Z");
    expect(result.overlap?.endUtc.toISOString()).toBe("2026-12-03T11:30:00.000Z");
    expect(result.overlap?.minutes).toBe(30);
    expect(result.flags).toEqual([]);
  });

  it("reports no overlap when work hours do not share a window", () => {
    const result = meetingOverlap("2026-12-03", [
      { name: "Santhoshkumar", zone: "Asia/Kolkata", startHour: 9, endHour: 10 },
      { name: "Priya", zone: "America/New_York", startHour: 9, endHour: 10 },
    ]);
    expect(result.overlap).toBeNull();
  });

  it("flags an attendee whose work start falls in a DST gap", () => {
    const result = meetingOverlap("2026-03-08", [
      { name: "Priya", zone: "America/New_York", startHour: 2, endHour: 10 },
      { name: "Santhoshkumar", zone: "Asia/Kolkata", startHour: 9, endHour: 17 },
    ]);
    expect(result.flags).toEqual([
      { attendee: "Priya", wall: { year: 2026, month: 3, day: 8, hour: 2, minute: 0 }, status: "gap" },
    ]);
    expect(result.overlap).toBeNull();
  });

  it("keeps the wall time and offset together for one instant", () => {
    const rendered = formatInZone(new Date("2026-07-15T12:00:00Z"), "America/New_York");
    expect(rendered.wall.hour).toBe(8);
    expect(rendered.offsetMinutes).toBe(-240);
  });
});
