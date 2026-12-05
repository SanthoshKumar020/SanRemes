import { describe, expect, it } from "vitest";
import { costDashboardOf, formatDuration, formatSpeed, sessionSpeed, tokenSpeedOf, type TraceListResponse, type UsageSummaryResponse } from "./token-cost";

const summary = (over: Partial<UsageSummaryResponse> = {}): UsageSummaryResponse => ({
  from: "2026-12-01T00:00:00Z", to: "2026-12-03T00:00:00Z", groupBy: "day",
  groups: [{ key: "day:2026-12-01", label: "2026-12-01", turns: 2, input: 100, output: 50, cachedInput: 0, costUsd: 0.02, unpriced: 0 }],
  total: { key: "total", label: "total", turns: 2, input: 100, output: 50, cachedInput: 0, costUsd: 0.02, unpriced: 0 },
  ...over,
});

const traces = (over: Partial<TraceListResponse> = {}): TraceListResponse => ({
  from: "2026-12-01T00:00:00Z", to: "2026-12-03T00:00:00Z",
  totals: { durationMs: 10_000, costUsd: 0.02, tokens: 150, input: 100, output: 50 },
  roots: [
    { id: "a", title: "Fix the login", startedAt: 2000, endedAt: 7000, running: false, timed: true, durationMs: 5000, tokens: 150, input: 100, output: 50, costUsd: 0.02 },
    { id: "b", title: "Morning brief", startedAt: 1000, endedAt: 2000, running: false, timed: false, durationMs: 1000, tokens: 10, input: 10, output: 0, costUsd: null },
  ],
  ...over,
});

describe("tokenSpeedOf", () => {
  it("divides output tokens by timed seconds", () => {
    expect(tokenSpeedOf({ output: 50, durationMs: 10_000 })).toBe(5);
  });
  it("says nothing with no timed work", () => {
    expect(tokenSpeedOf({ output: 50, durationMs: 0 })).toBeNull();
    expect(tokenSpeedOf({ output: 0, durationMs: 10_000 })).toBeNull();
  });
});

describe("sessionSpeed", () => {
  it("is null for an untimed session even with output tokens", () => {
    expect(sessionSpeed(traces().roots[1]!)).toBeNull();
    expect(sessionSpeed(traces().roots[0]!)).toBe(10);
  });
});

describe("formatSpeed", () => {
  it("rounds fast speeds and keeps one decimal for slow ones", () => {
    expect(formatSpeed(123.4)).toBe("123 tok/s");
    expect(formatSpeed(5)).toBe("5.0 tok/s");
    expect(formatSpeed(null)).toBeNull();
  });
});

describe("formatDuration", () => {
  it("says seconds, then minutes, then hours", () => {
    expect(formatDuration(45_000)).toBe("45s");
    expect(formatDuration(125_000)).toBe("2m 05s");
    expect(formatDuration(3_660_000)).toBe("1h 01m");
  });
});

describe("costDashboardOf", () => {
  it("keeps the totals, orders sessions newest first, and takes the overall speed", () => {
    const dashboard = costDashboardOf(summary(), traces());
    expect(dashboard.total.costUsd).toBe(0.02);
    expect(dashboard.sessions.map((session) => session.id)).toEqual(["a", "b"]);
    expect(dashboard.speed).toBe(5);
    expect(dashboard.days).toHaveLength(1);
  });
  it("has no speed when nothing timed was recorded", () => {
    const dashboard = costDashboardOf(summary(), traces({ totals: { durationMs: 0, costUsd: null, tokens: 0, input: 0, output: 0 } }));
    expect(dashboard.speed).toBeNull();
  });
});
