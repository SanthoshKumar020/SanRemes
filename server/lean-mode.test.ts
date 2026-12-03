import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { defaultCheapModel, leanReceipts, runLean, type LeanModelResult, type LeanRunner } from "./lean-mode.ts";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-lean-"));
}

function cheapOk(text = "cheap answer"): LeanModelResult {
  return { text, inputTokens: 100, outputTokens: 50, costUsd: 0, ok: true };
}

function failed(error = "cheap model timed out"): LeanModelResult {
  return { text: "", inputTokens: 10, outputTokens: 0, costUsd: 0, ok: false, error };
}

describe("runLean", () => {
  it("runs on the cheap model and receipts the real cost when it succeeds", async () => {
    const dir = tempDir();
    try {
      const seen: string[] = [];
      const run: LeanRunner = async (task, model) => {
        seen.push(model);
        expect(task).toBe("summarise this");
        return cheapOk();
      };
      const result = await runLean("run-1", "summarise this", { capUsd: 0.5 }, run, dir);
      expect(result?.text).toBe("cheap answer");
      expect(result?.receipt).toMatchObject({ modelUsed: defaultCheapModel(), escalated: false, ok: true, costUsd: 0, capUsd: 0.5 });
      expect(seen).toEqual([defaultCheapModel()]);
      expect(leanReceipts(dir)).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("escalates once to the strong model when the cheap run fails, and totals the cost", async () => {
    const dir = tempDir();
    try {
      const seen: string[] = [];
      const run: LeanRunner = async (_task, model) => {
        seen.push(model);
        return model === "strong-model" ? { ...cheapOk("strong answer"), costUsd: 0.02 } : failed();
      };
      const result = await runLean("run-2", "fix the bug", { capUsd: 1, strongModel: "strong-model" }, run, dir);
      expect(result?.text).toBe("strong answer");
      expect(result?.receipt).toMatchObject({ modelUsed: "strong-model", escalated: true, ok: true, costUsd: 0.02 });
      expect(seen).toEqual([defaultCheapModel(), "strong-model"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not escalate without a strong model, and reports the cheap failure", async () => {
    const dir = tempDir();
    try {
      const run: LeanRunner = async () => failed("rate limited");
      const result = await runLean("run-3", "do it", { capUsd: 1 }, run, dir);
      expect(result?.text).toBeNull();
      expect(result?.receipt).toMatchObject({ escalated: false, ok: false, error: "rate limited" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses before the call when the cap is already reached, and refuses escalation past the cap", async () => {
    const dir = tempDir();
    try {
      let calls = 0;
      const run: LeanRunner = async () => {
        calls += 1;
        return failed();
      };
      const spent = await runLean("run-4", "do it", { capUsd: 0.5, spentUsd: 0.5, strongModel: "strong-model" }, run, dir);
      expect(spent?.text).toBeNull();
      expect(spent?.receipt.refusedOverCap).toBe(true);
      expect(calls).toBe(0);
      const overCap = await runLean("run-5", "do it", { capUsd: 0.1, spentUsd: 0.09, strongModel: "strong-model" }, async () => ({ ...failed(), costUsd: 0.05 }), dir);
      expect(overCap?.receipt).toMatchObject({ refusedOverCap: true, ok: false });
      expect(leanReceipts(dir)).toHaveLength(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("treats a throwing runner as a failed run, and never invents a cost", async () => {
    const dir = tempDir();
    try {
      const run: LeanRunner = async () => {
        throw new Error("transport blew up");
      };
      const result = await runLean("run-6", "do it", { capUsd: 1 }, run, dir);
      expect(result?.receipt).toMatchObject({ ok: false, error: "transport blew up", costUsd: null });
      expect(leanReceipts(dir)[0]!.costUsd).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses an unusable run id, task, or cap", async () => {
    const dir = tempDir();
    try {
      const run: LeanRunner = async () => cheapOk();
      expect(await runLean("", "do it", { capUsd: 1 }, run, dir)).toBeNull();
      expect(await runLean("run-7", "", { capUsd: 1 }, run, dir)).toBeNull();
      expect(await runLean("run-7", "do it", { capUsd: -1 }, run, dir)).toBeNull();
      expect(leanReceipts(dir)).toHaveLength(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
