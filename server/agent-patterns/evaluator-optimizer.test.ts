import { describe, expect, it, vi } from "vitest";

import { evaluateOptimize } from "./evaluator-optimizer.ts";

describe("evaluateOptimize", () => {
  it("passes on the first evaluation without improving", async () => {
    const improve = vi.fn(async (output: string) => `${output}!`);
    const result = await evaluateOptimize({
      initial: "draft",
      criteria: ["clear"],
      threshold: 0.8,
      evaluate: async () => ({ score: 0.9, passed: true, notes: [] }),
      improve,
    });
    expect(result).toEqual({ output: "draft", score: 0.9, passed: true, iterations: 0, history: [{ score: 0.9, passed: true, notes: [] }] });
    expect(improve).not.toHaveBeenCalled();
  });

  it("improves once and then passes", async () => {
    let calls = 0;
    const result = await evaluateOptimize({
      initial: "draft",
      criteria: ["clear"],
      threshold: 0.8,
      evaluate: async () => {
        calls += 1;
        return calls === 1 ? { score: 0.5, passed: false, notes: ["vague"] } : { score: 0.9, passed: true, notes: [] };
      },
      improve: async (output: string) => `${output} (clearer)`,
    });
    expect(result.output).toBe("draft (clearer)");
    expect(result.iterations).toBe(1);
    expect(result.passed).toBe(true);
    expect(result.history).toHaveLength(2);
  });

  it("stops at the iteration budget and reports the failure", async () => {
    const result = await evaluateOptimize({
      initial: "draft",
      criteria: ["clear"],
      threshold: 0.8,
      maxIterations: 2,
      evaluate: async () => ({ score: 0.5, passed: false, notes: ["vague"] }),
      improve: async (output: string) => `${output}!`,
    });
    expect(result.iterations).toBe(2);
    expect(result.passed).toBe(false);
    expect(result.history).toHaveLength(3);
  });

  it("calls an initial function to produce the first draft", async () => {
    const result = await evaluateOptimize({
      initial: async () => "generated",
      criteria: ["clear"],
      threshold: 0.5,
      evaluate: async () => ({ score: 0.6, passed: true, notes: [] }),
      improve: async (output: string) => output,
    });
    expect(result.output).toBe("generated");
  });

  it("rejects an out-of-range threshold or a negative iteration budget", async () => {
    await expect(
      evaluateOptimize({
        initial: "draft",
        criteria: [],
        threshold: 1.5,
        evaluate: async () => ({ score: 1, passed: true, notes: [] }),
        improve: async (output: string) => output,
      }),
    ).rejects.toThrow("threshold must be between 0 and 1");
    await expect(
      evaluateOptimize({
        initial: "draft",
        criteria: [],
        threshold: 0.5,
        maxIterations: -1,
        evaluate: async () => ({ score: 1, passed: true, notes: [] }),
        improve: async (output: string) => output,
      }),
    ).rejects.toThrow("maxIterations must be 0 or more");
  });
});
