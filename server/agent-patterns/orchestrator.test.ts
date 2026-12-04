import { describe, expect, it } from "vitest";

import { orchestrate, type OrchestrateArgs, type WorkerResult } from "./orchestrator.ts";

const assembleOk = (results: readonly WorkerResult[]): string =>
  results.filter((result) => result.ok).map((result) => result.output).join(" | ");

function baseArgs(overrides: Partial<OrchestrateArgs> = {}): OrchestrateArgs {
  return {
    goal: "build the page",
    steps: [
      { id: "a", title: "research" },
      { id: "b", title: "write", dependsOn: ["a"] },
      { id: "c", title: "design" },
    ],
    assign: () => "worker-1",
    dispatch: async (assignment) => ({ stepId: assignment.stepId, ok: true, output: assignment.title }),
    assemble: assembleOk,
    ...overrides,
  };
}

describe("orchestrate", () => {
  it("runs independent steps together and respects dependencies", async () => {
    const seen: string[][] = [];
    const result = await orchestrate(baseArgs({
      dispatch: async (assignment) => {
        seen.push([assignment.stepId]);
        return { stepId: assignment.stepId, ok: true, output: assignment.title };
      },
    }));
    expect(result.status).toBe("complete");
    expect(result.rounds).toBe(2);
    expect(result.assembled).toBe("research | design | write");
    expect(result.results.map((item) => item.stepId)).toEqual(["a", "c", "b"]);
  });

  it("revises a failed step and finishes with the replacement", async () => {
    const attempts = new Map<string, number>();
    const result = await orchestrate(baseArgs({
      dispatch: async (assignment) => {
        const count = (attempts.get(assignment.stepId) ?? 0) + 1;
        attempts.set(assignment.stepId, count);
        if (assignment.stepId === "b") return { stepId: "b", ok: false, output: "", note: "bad draft" };
        return { stepId: assignment.stepId, ok: true, output: assignment.title };
      },
      revise: (failed) => (failed.stepId === "b" ? [{ id: "b2", title: "rewrite" }] : null),
    }));
    expect(result.status).toBe("complete");
    expect(result.assembled).toBe("research | design | rewrite");
  });

  it("blocks when a failed step cannot be revised", async () => {
    const result = await orchestrate(baseArgs({
      dispatch: async (assignment) =>
        assignment.stepId === "a"
          ? { stepId: "a", ok: false, output: "", note: "no sources" }
          : { stepId: assignment.stepId, ok: true, output: assignment.title },
    }));
    expect(result.status).toBe("blocked");
    expect(result.assembled).toBe("design");
  });

  it("reports check-failed when the assembled result fails the quality gate", async () => {
    const result = await orchestrate(baseArgs({
      check: () => ({ ok: false, note: "missing section" }),
    }));
    expect(result.status).toBe("check-failed");
    expect(result.assembled).toBe("research | design | write");
  });

  it("treats a dispatch throw as a failed step", async () => {
    const result = await orchestrate(baseArgs({
      dispatch: async (assignment) => {
        if (assignment.stepId === "c") throw new Error("worker down");
        return { stepId: assignment.stepId, ok: true, output: assignment.title };
      },
    }));
    expect(result.status).toBe("blocked");
    expect(result.results.find((item) => item.stepId === "c")?.note).toBe("worker down");
  });
});
