import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { GoalsStore } from "./goals/store.ts";
import { closeSustainedGoal, registerSustainedGoal, sustainedGoalForThread } from "./sustained-goals.ts";

describe("sustained goals", () => {
  let dir: string;
  let store: GoalsStore;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "sustained-goals-"));
    store = new GoalsStore({ dataDir: dir });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("registers a run's objective as the thread's active goal", () => {
    expect(sustainedGoalForThread("b1", "t1", store)).toBeUndefined();
    const goal = registerSustainedGoal("b1", "t1", "Review the tests", "run-1", store);
    expect(goal).toMatchObject({ title: "Review the tests", threadId: "t1", runId: "run-1", status: "active" });
    expect(sustainedGoalForThread("b1", "t1", store)).toMatchObject({ id: goal!.id });
    expect(sustainedGoalForThread("b1", "t2", store)).toBeUndefined();
    expect(sustainedGoalForThread("b2", "t1", store)).toBeUndefined();
  });

  it("re-registering the same run returns the existing goal", () => {
    const first = registerSustainedGoal("b1", "t1", "Review the tests", "run-1", store);
    const again = registerSustainedGoal("b1", "t1", "Review the tests", "run-1", store);
    expect(again?.id).toBe(first?.id);
    expect(store.list("b1")).toHaveLength(1);
  });

  it("a new goal supersedes the thread's previous goal with an honest recap", () => {
    const first = registerSustainedGoal("b1", "t1", "First objective", "run-1", store);
    const second = registerSustainedGoal("b1", "t1", "Second objective", "run-2", store);
    expect(second?.id).not.toBe(first?.id);
    const [done, active] = store.list("b1").sort((a, b) => a.createdAt - b.createdAt);
    expect(done).toMatchObject({ id: first?.id, status: "done", recap: "Superseded by a new goal." });
    expect(active).toMatchObject({ id: second?.id, status: "active" });
  });

  it("closing a run writes its outcome as the goal's recap", () => {
    registerSustainedGoal("b1", "t1", "Review the tests", "run-1", store);
    const closed = closeSustainedGoal("b1", "t1", "run-1", "needs-input", "Waiting on the person.", store);
    expect(closed).toMatchObject({ status: "done", recap: "Waiting on the person." });
    expect(sustainedGoalForThread("b1", "t1", store)).toBeUndefined();
  });

  it("closing with no detail falls back to a plain sentence per outcome", () => {
    registerSustainedGoal("b1", "t1", "Review the tests", "run-1", store);
    const closed = closeSustainedGoal("b1", "t1", "run-1", "limit-reached", "  ", store);
    expect(closed).toMatchObject({ status: "done", recap: "Ran out of turns." });
  });

  it("closing is a no-op for another run or another thread", () => {
    registerSustainedGoal("b1", "t1", "Review the tests", "run-1", store);
    expect(closeSustainedGoal("b1", "t1", "run-2", "completed", "Done.", store)).toBeUndefined();
    expect(closeSustainedGoal("b1", "t2", "run-1", "completed", "Done.", store)).toBeUndefined();
    expect(sustainedGoalForThread("b1", "t1", store)?.status).toBe("active");
  });

  it("the goal survives a restart: a second store on the same file sees it", () => {
    registerSustainedGoal("b1", "t1", "Review the tests", "run-1", store);
    const again = new GoalsStore({ dataDir: dir });
    expect(sustainedGoalForThread("b1", "t1", again)).toMatchObject({ title: "Review the tests", status: "active" });
  });
});
