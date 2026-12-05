import { describe, expect, it } from "vitest";
import { evidenceBearingTasks, showYourWorkFor, workSummary } from "./show-your-work";
import type { Task } from "../../shared/tasks";

const task = (patch: Partial<Task> = {}): Task => ({
  id: "t1", title: "Fix the login", goal: "Make login work again", assigneeBotId: "b1",
  state: "running", lockedBy: "b1", lockedAt: 1000,
  approvedTests: ["login works", "logout works"],
  testResults: { "login works": "pass" },
  history: [], createdAt: 1000, updatedAt: 2000, ...patch,
});

describe("showYourWorkFor", () => {
  it("marks each approved test passed, failed, or not run", () => {
    const evidence = showYourWorkFor(task({ testResults: { "login works": "pass", "logout works": "fail" } }));
    expect(evidence.rows).toEqual([
      { criterion: "login works", status: "passed" },
      { criterion: "logout works", status: "failed" },
    ]);
    expect(evidence.verdict).toBe("blocked");
  });
  it("is ready only when every approved test passed", () => {
    const evidence = showYourWorkFor(task({ testResults: { "login works": "pass", "logout works": "pass" } }));
    expect(evidence.verdict).toBe("ready");
    expect(evidence.blockers).toEqual([]);
  });
  it("is untested when an approved test never ran", () => {
    expect(showYourWorkFor(task()).verdict).toBe("untested");
    expect(showYourWorkFor(task()).blockers).toEqual(["logout works"]);
  });
  it("flags results for tests no longer approved as stale", () => {
    const evidence = showYourWorkFor(task({ testResults: { "login works": "pass", "old test": "pass" } }));
    expect(evidence.rows).toContainEqual({ criterion: "old test", status: "stale" });
  });
  it("has no criteria when nothing was approved", () => {
    const evidence = showYourWorkFor(task({ approvedTests: [], testResults: {} }));
    expect(evidence.verdict).toBe("no-criteria");
    expect(evidence.rows).toEqual([]);
  });
});

describe("evidenceBearingTasks", () => {
  it("keeps only tasks with approved tests or results", () => {
    const tasks = [
      task({ id: "a" }),
      task({ id: "b", approvedTests: [], testResults: {} }),
      task({ id: "c", approvedTests: [], testResults: { "login works": "pass" } }),
    ];
    expect(evidenceBearingTasks(tasks).map((entry) => entry.id)).toEqual(["a", "c"]);
  });
});

describe("workSummary", () => {
  it("counts each verdict once", () => {
    const items = [
      showYourWorkFor(task({ testResults: { "login works": "pass", "logout works": "pass" } })),
      showYourWorkFor(task()),
      showYourWorkFor(task({ approvedTests: [], testResults: {} })),
    ];
    expect(workSummary(items)).toEqual({ ready: 1, blocked: 0, untested: 1, noCriteria: 1 });
  });
});
