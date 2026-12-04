import { describe, expect, it } from "vitest";

import { buildProposerPrompt, renderSim } from "./prompts.ts";
import { closeAttempt, createSimHandle, mergeProblem, mergeSim, openAttempt } from "./record.ts";
import { emptySim, type SimProblem } from "./sim.ts";

const INPUT = {
  problemName: "Windows paths break the fixture runner",
  round: 1,
  sample: "fixture-runner",
  what: "Normalize paths to posix before comparing",
  files: ["server/testing/fixture.ts"],
  predicted: ["win-path-1", "win-path-2"],
  domain: "workspace/v0.1.38/copilot",
};

describe("openAttempt", () => {
  it("opens a new problem with the first id", () => {
    const { sim, problemId, attemptIndex } = openAttempt(emptySim(), INPUT);
    expect(problemId).toBe("P1");
    expect(attemptIndex).toBe(0);
    expect(sim.next_id).toBe(2);
    expect(sim.problems).toHaveLength(1);
    const attempt = sim.problems[0]?.attempts[0];
    expect(attempt?.accepted).toBe(true);
    expect(attempt?.predicted).toEqual(["win-path-1", "win-path-2"]);
    expect(attempt?.fixed).toEqual([]);
    expect(attempt?.total).toBe(0);
  });

  it("reuses the problem when the root-cause text matches exactly", () => {
    const first = openAttempt(emptySim(), INPUT);
    const second = openAttempt(first.sim, { ...INPUT, round: 2, what: "Retry the comparison once" });
    expect(second.problemId).toBe("P1");
    expect(second.attemptIndex).toBe(1);
    expect(second.sim.problems).toHaveLength(1);
    expect(second.sim.problems[0]?.attempts).toHaveLength(2);
    expect(second.sim.next_id).toBe(2);
  });

  it("opens a new problem for a different root cause", () => {
    const first = openAttempt(emptySim(), INPUT);
    const second = openAttempt(first.sim, { ...INPUT, problemName: "Flaky Playwright timing" });
    expect(second.problemId).toBe("P2");
    expect(second.sim.problems).toHaveLength(2);
  });

  it("rejects an empty root-cause name", () => {
    expect(() => openAttempt(emptySim(), { ...INPUT, problemName: "" })).toThrow("must not be empty");
  });

  it("does not mutate the input ledger", () => {
    const sim = emptySim();
    openAttempt(sim, INPUT);
    expect(sim.problems).toHaveLength(0);
  });
});

describe("closeAttempt", () => {
  it("records the outcome after evaluation", () => {
    const opened = openAttempt(emptySim(), INPUT);
    const closed = closeAttempt(opened.sim, "P1", 0, { fixed: ["win-path-1"], missed: ["win-path-2"], passed: 4, total: 5 });
    const attempt = closed.problems[0]?.attempts[0];
    expect(attempt?.fixed).toEqual(["win-path-1"]);
    expect(attempt?.missed).toEqual(["win-path-2"]);
    expect(attempt?.passed).toBe(4);
    expect(attempt?.total).toBe(5);
  });

  it("records a regression the same way as a success", () => {
    const opened = openAttempt(emptySim(), INPUT);
    const closed = closeAttempt(opened.sim, "P1", 0, { fixed: [], missed: ["win-path-1", "win-path-2"], passed: 2, total: 5 });
    const attempt = closed.problems[0]?.attempts[0];
    expect(attempt?.fixed).toEqual([]);
    expect(attempt?.missed).toEqual(["win-path-1", "win-path-2"]);
    expect(attempt?.passed).toBe(2);
  });

  it("rejects a second close of the same attempt", () => {
    const opened = openAttempt(emptySim(), INPUT);
    const closed = closeAttempt(opened.sim, "P1", 0, { fixed: ["win-path-1"], missed: [], passed: 5, total: 5 });
    expect(() => closeAttempt(closed, "P1", 0, { fixed: [], missed: [], passed: 5, total: 5 })).toThrow("already has an outcome");
  });

  it("rejects an unknown problem id and an unknown attempt", () => {
    const opened = openAttempt(emptySim(), INPUT);
    expect(() => closeAttempt(opened.sim, "P9", 0, { fixed: [], missed: [], passed: 0, total: 1 })).toThrow('unknown problem id "P9"');
    expect(() => closeAttempt(opened.sim, "P1", 3, { fixed: [], missed: [], passed: 0, total: 1 })).toThrow("has no attempt 3");
  });

  it("rejects an outcome with passed above total", () => {
    const opened = openAttempt(emptySim(), INPUT);
    expect(() => closeAttempt(opened.sim, "P1", 0, { fixed: [], missed: [], passed: 6, total: 5 })).toThrow("between 0 and total");
  });
});

describe("mergeProblem", () => {
  const incoming: SimProblem = {
    id: "P6",
    name: "Windows paths break the fixture runner",
    opened_round: 1,
    attempts: [
      {
        round: 1,
        sample: "fixture-runner",
        accepted: true,
        backfilled: true,
        what: "Normalize paths to posix before comparing",
        files: ["server/testing/fixture.ts"],
        predicted: ["win-path-1"],
        fixed: ["win-path-1"],
        missed: [],
        passed: 5,
        total: 5,
        domain: "workspace/v0.1.37/copilot",
      },
    ],
  };

  it("folds an identical root cause into the existing problem and records the alias", () => {
    const opened = openAttempt(emptySim(), INPUT);
    const { sim, mergedInto } = mergeProblem(opened.sim, incoming);
    expect(mergedInto).toBe("P1");
    expect(sim.aliases).toEqual({ P6: "P1" });
    expect(sim.problems).toHaveLength(1);
    expect(sim.problems[0]?.attempts).toHaveLength(2);
    expect(sim.problems[0]?.attempts[1]?.backfilled).toBe(true);
  });

  it("adds a new root cause untouched", () => {
    const opened = openAttempt(emptySim(), INPUT);
    const { sim, mergedInto } = mergeProblem(opened.sim, { ...incoming, id: "P7", name: "Flaky Playwright timing" });
    expect(mergedInto).toBe("P7");
    expect(sim.problems).toHaveLength(2);
    expect(sim.aliases).toEqual({});
  });

  it("reissues the id when it collides with a different problem", () => {
    const opened = openAttempt(emptySim(), INPUT);
    const { sim, mergedInto } = mergeProblem(opened.sim, { ...incoming, id: "P1", name: "Flaky Playwright timing" });
    expect(mergedInto).toBe("P2");
    expect(sim.aliases).toEqual({ P1: "P2" });
    expect(sim.problems).toHaveLength(2);
  });
});

describe("mergeSim", () => {
  it("merges a whole carried ledger", () => {
    const first = openAttempt(emptySim(), INPUT);
    const carried = openAttempt(emptySim(), { ...INPUT, problemName: "Flaky Playwright timing", what: "Wait for network idle" });
    const merged = mergeSim(first.sim, carried.sim);
    expect(merged.problems.map((problem) => problem.id)).toEqual(["P1", "P2"]);
    expect(merged.problems[1]?.name).toBe("Flaky Playwright timing");
  });
});

describe("createSimHandle", () => {
  it("tracks one ledger through an open, a close and a render", () => {
    const handle = createSimHandle(emptySim(), renderSim);
    const opened = handle.openAttempt(INPUT);
    expect(handle.memory.problems).toHaveLength(1);
    handle.closeAttempt(opened.problemId, opened.attemptIndex, { fixed: ["win-path-1"], missed: ["win-path-2"], passed: 4, total: 5 });
    expect(handle.render()).toContain("score 4/5");
    expect(buildProposerPrompt({ sim: handle.memory, task: "t", failures: [], candidateCount: 1 })).toContain("P1:");
  });

  it("merges through the handle", () => {
    const handle = createSimHandle(emptySim(), renderSim);
    handle.openAttempt(INPUT);
    const result = handle.mergeProblem({
      id: "P9",
      name: "Windows paths break the fixture runner",
      opened_round: 1,
      attempts: [],
    });
    expect(result.mergedInto).toBe("P1");
    expect(handle.memory.aliases).toEqual({ P9: "P1" });
  });
});
