import { describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return { ...original, api: fixture.api };
});

import { completeSustainedGoal, findActiveSustainedGoal } from "./sustained-goals.ts";
import type { SharedGoal } from "./clarity-goals.ts";

const goal = (overrides: Partial<SharedGoal["goal"]> = {}): SharedGoal => ({
  botId: "b1",
  botName: "Bot",
  goal: {
    id: "g1",
    title: "Review the tests",
    status: "active",
    createdAt: 1,
    updatedAt: 1,
    threadId: "t1",
    runId: "run-1",
    ...overrides,
  },
});

describe("findActiveSustainedGoal", () => {
  it("finds the thread's active sustained goal and ignores the rest", () => {
    const goals = [
      goal(),
      goal({ id: "g2", threadId: "t2" }),
      goal({ id: "g3", status: "done" }),
      goal({ id: "g4", threadId: undefined }),
    ];
    expect(findActiveSustainedGoal(goals, "t1")?.goal.id).toBe("g1");
    expect(findActiveSustainedGoal(goals, "t2")?.goal.id).toBe("g2");
    expect(findActiveSustainedGoal(goals, "t3")).toBeUndefined();
  });
});

describe("completeSustainedGoal", () => {
  it("marks the goal done with a recap, and reports a refusal as false", async () => {
    fixture.api.mockResolvedValueOnce({ ok: true });
    expect(await completeSustainedGoal("b1", "g1")).toBe(true);
    expect(fixture.api).toHaveBeenCalledWith("/api/bots/b1/goals/g1", {
      method: "PATCH",
      body: JSON.stringify({ status: "done", recap: "Closed by you." }),
    });
    fixture.api.mockRejectedValueOnce(new Error("refused"));
    expect(await completeSustainedGoal("b1", "g1")).toBe(false);
  });
});
