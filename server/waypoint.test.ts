import { describe, expect, it } from "vitest";

import type { RunningTasksDeps, RunningTurn } from "./running-tasks.ts";
import { collectWaypoints, WAYPOINT_REMIND_AFTER_MS } from "./waypoint.ts";

const NOW = 1_700_000_000_000;

function deps(turns: readonly RunningTurn[]): RunningTasksDeps {
  return {
    turns: () => turns,
    routineRuns: () => [],
    tasks: () => [],
    batches: () => [],
    botName: (id) => (id === "bot-1" ? "Scout" : null),
    threadTitle: (_botId, threadId) => (threadId === "thread-1" ? "Review the draft" : null),
  };
}

describe("waypoint", () => {
  it("marks a turn waiting on an answer, with its reminder time", () => {
    const points = collectWaypoints(deps([{ botId: "bot-1", threadId: "thread-1", status: "needs_input", text: "Which logo?", createdAt: NOW - 60_000, startedAt: NOW - 60_000 }]), NOW);
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({
      botId: "bot-1",
      botName: "Scout",
      waitingOn: "you",
      what: "Review the draft",
      since: NOW - 60_000,
      remindAt: NOW - 60_000 + WAYPOINT_REMIND_AFTER_MS,
      overdue: false,
      threadId: "thread-1",
    });
  });

  it("calls a wait overdue past the reminder window", () => {
    const points = collectWaypoints(deps([{ botId: "bot-1", threadId: "thread-1", status: "waiting", createdAt: NOW - WAYPOINT_REMIND_AFTER_MS - 1 }]), NOW);
    expect(points[0]!.overdue).toBe(true);
  });

  it("ignores running turns: only parked work waits on someone", () => {
    const points = collectWaypoints(deps([
      { botId: "bot-1", threadId: "thread-1", status: "running", createdAt: NOW },
      { botId: "bot-1", threadId: "thread-2", status: "source", createdAt: NOW },
    ]), NOW);
    expect(points).toEqual([]);
  });

  it("orders oldest waits first", () => {
    const points = collectWaypoints(deps([
      { botId: "bot-1", threadId: "thread-2", status: "waiting", createdAt: NOW - 1_000 },
      { botId: "bot-1", threadId: "thread-1", status: "waiting", createdAt: NOW - 60_000 },
    ]), NOW);
    expect(points.map((point) => point.threadId)).toEqual(["thread-1", "thread-2"]);
  });
});
