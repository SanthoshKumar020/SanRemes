import { describe, expect, it } from "vitest";
import { liveWorkerRows } from "./live-workers";
import type { RunningTaskRow } from "./running-tasks";

const row = (patch: Partial<RunningTaskRow> = {}): RunningTaskRow => ({
  kind: "turn", id: "r1", botId: "b1", botName: "Ada", title: "Draft the reply",
  startedAt: 10_000, state: "running", ...patch,
});

describe("liveWorkerRows", () => {
  it("orders running before waiting, oldest first within each state", () => {
    const rows = liveWorkerRows([
      row({ id: "w1", state: "waiting", startedAt: 1000 }),
      row({ id: "r2", startedAt: 9000 }),
      row({ id: "r1", startedAt: 2000 }),
    ], 20_000);
    expect(rows.map((entry) => entry.id)).toEqual(["r1", "r2", "w1"]);
  });
  it("flags a wait past the stall window and keeps a fresh one clear", () => {
    const rows = liveWorkerRows([
      row({ id: "old", state: "waiting", startedAt: 1000 }),
      row({ id: "new", state: "waiting", startedAt: 1_900_000 }),
    ], 2_000_000);
    expect(rows.find((entry) => entry.id === "old")?.stalled).toBe(true);
    expect(rows.find((entry) => entry.id === "new")?.stalled).toBe(false);
  });
  it("falls back to the bot id when no name was recorded", () => {
    expect(liveWorkerRows([row({ botName: null })], 20_000)[0]?.botName).toBe("b1");
  });
  it("reports elapsed time since the row started", () => {
    expect(liveWorkerRows([row({ startedAt: 5000 })], 20_000)[0]?.elapsedMs).toBe(15_000);
  });
});
