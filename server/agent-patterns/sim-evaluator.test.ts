import { describe, expect, it, vi } from "vitest";

import { emptySim } from "../sim-memory/sim.ts";
import { evaluateOptimizeWithSim, type SimCandidate } from "./sim-evaluator.ts";

const candidate: SimCandidate = {
  problemName: "prompts repeat the failing step",
  what: "restate the failing step before retrying",
  files: ["server/prompts.ts"],
  predicted: ["retry-loops", "vague-errors"],
};

const base = {
  sim: emptySim(),
  task: "cut retry loops",
  failures: ["retry-loops", "vague-errors"],
  criteria: ["no retry loops"],
  threshold: 0.8,
  domain: "test/harness",
  sample: "case-1",
  propose: async () => [candidate],
  select: async () => 0,
  initial: async () => "draft",
};

describe("evaluateOptimizeWithSim", () => {
  it("records the chosen candidate with predictions before evaluation and outcomes after", async () => {
    const propose = vi.fn(async (_prompt: string) => [candidate]);
    const select = vi.fn(async (_prompt: string) => 0);
    const { result, sim } = await evaluateOptimizeWithSim({
      ...base,
      propose,
      select,
      evaluate: async () => ({ score: 0.9, passed: true, notes: [] }),
      improve: async (output) => output,
    });
    expect(result.passed).toBe(true);
    expect(result.iterations).toBe(0);
    expect(sim.problems).toHaveLength(1);
    expect(sim.problems[0]!.name).toBe(candidate.problemName);
    expect(sim.problems[0]!.attempts).toHaveLength(1);
    const attempt = sim.problems[0]!.attempts[0]!;
    expect(attempt.accepted).toBe(true);
    expect(attempt.predicted).toEqual(["retry-loops", "vague-errors"]);
    expect(attempt.fixed).toEqual(["retry-loops", "vague-errors"]);
    expect(attempt.missed).toEqual([]);
    expect(attempt.passed).toBe(1);
    expect(attempt.total).toBe(1);
    // The proposer and the selector both saw the complete memory.
    expect(propose.mock.calls[0]![0]).toContain("Self-Improvement Memory");
    expect(select.mock.calls[0]![0]).toContain("Self-Improvement Memory");
    expect(select.mock.calls[0]![0]).toContain(candidate.problemName);
  });

  it("records a failure the same way, and the next round predicts only what is still missed", async () => {
    let calls = 0;
    const { result, sim } = await evaluateOptimizeWithSim({
      ...base,
      maxIterations: 1,
      evaluate: async () => {
        calls += 1;
        return calls === 1
          ? { score: 0.4, passed: false, notes: [], fixed: ["retry-loops"], missed: ["vague-errors"] }
          : { score: 0.9, passed: true, notes: [] };
      },
      improve: async (output) => `${output}!`,
    });
    expect(result.passed).toBe(true);
    expect(result.iterations).toBe(1);
    const attempts = sim.problems[0]!.attempts;
    expect(attempts).toHaveLength(2);
    expect(attempts[0]!.fixed).toEqual(["retry-loops"]);
    expect(attempts[0]!.missed).toEqual(["vague-errors"]);
    expect(attempts[0]!.passed).toBe(0);
    expect(attempts[1]!.predicted).toEqual(["vague-errors"]);
    expect(attempts[1]!.round).toBe(1);
  });

  it("reuses the problem when the root-cause text matches", async () => {
    const first = await evaluateOptimizeWithSim({
      ...base,
      evaluate: async () => ({ score: 0.9, passed: true, notes: [] }),
      improve: async (output) => output,
    });
    const second = await evaluateOptimizeWithSim({
      ...base,
      sim: first.sim,
      evaluate: async () => ({ score: 0.9, passed: true, notes: [] }),
      improve: async (output) => output,
    });
    expect(second.sim.problems).toHaveLength(1);
    expect(second.sim.problems[0]!.attempts).toHaveLength(2);
  });

  it("rejects an empty proposal and an unknown selection", async () => {
    await expect(evaluateOptimizeWithSim({
      ...base,
      propose: async () => [],
      evaluate: async () => ({ score: 1, passed: true, notes: [] }),
      improve: async (output) => output,
    })).rejects.toThrow("no candidates");
    await expect(evaluateOptimizeWithSim({
      ...base,
      select: async () => 3,
      evaluate: async () => ({ score: 1, passed: true, notes: [] }),
      improve: async (output) => output,
    })).rejects.toThrow("unknown candidate");
  });
});
