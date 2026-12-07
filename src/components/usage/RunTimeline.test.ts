import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TraceDetail, TraceTurn } from "../../../shared/usage-trace";
import { RunTimeline, timelineEvents } from "./RunTimeline";

const T0 = Date.UTC(2026, 9, 22, 9, 0, 0);
const turn = (id: string, botName: string, start: number, end: number | undefined, extra: Partial<TraceTurn> = {}): TraceTurn => ({
  kind: "turn", id, threadId: id, turnId: "t", botId: id, botName, model: "claude-sonnet-5-5", driverKind: "claude",
  startedAt: T0 + start, ...(end === undefined ? { running: true } : { endedAt: T0 + end }), timed: true, status: "ok",
  costUsd: 0.05, tokens: { input: 1_000, cachedInput: 600, output: 200 }, usageStatus: "complete", children: [], ...extra,
});
const detail = (turns: TraceTurn[]): TraceDetail => ({
  root: {
    id: "root", title: "Launch work", source: "person", startedAt: T0, endedAt: T0 + 51_000, running: false, timed: true,
    bots: [], usageStatus: "complete", durationMs: 51_000, costUsd: 0.42, tokens: 85_200, input: 80_000, cachedInput: 60_000, output: 5_200, steps: 4, tools: 10, errors: 1,
  },
  turns,
});

describe("timelineEvents", () => {
  it("orders turns by start and marks where the work changed hands", () => {
    const events = timelineEvents([
      turn("writer", "Writer", 2_000, 37_000),
      turn("chief", "Chief", 0, 51_000),
      turn("writer-2", "Writer", 38_000, 50_000, { botId: "writer" }),
    ]);
    expect(events.map((event) => event.botName)).toEqual(["Chief", "Writer", "Writer"]);
    expect(events.map((event) => event.handoffFrom)).toEqual([undefined, "Chief", undefined]);
    expect(events[1]!.tokens).toBe(1_800);
  });

  it("keeps an untimed turn as a point in the order it started", () => {
    const events = timelineEvents([turn("old", "Old", 0, undefined, { timed: false, endedAt: T0 + 5_000 })]);
    expect(events[0]).toMatchObject({ botName: "Old", timed: false });
  });
});

describe("RunTimeline", () => {
  it("shows the handoff line between bots and each turn's bot", () => {
    const html = renderToStaticMarkup(createElement(RunTimeline, { detail: detail([
      turn("chief", "Chief", 0, 51_000),
      turn("writer", "Writer", 2_000, 37_000),
    ]) }));
    expect(html).toContain("Chief handed off to Writer");
    expect(html).toContain("Chief");
    expect(html).toContain("Writer");
  });

  it("says so when a run has no turns", () => {
    expect(renderToStaticMarkup(createElement(RunTimeline, { detail: detail([]) }))).toContain("no turns yet");
  });
});
