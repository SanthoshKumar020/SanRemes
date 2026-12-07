import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { checkpointsFor, latestCheckpoint, recordProgress } from "./agent-checkpoint.ts";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-checkpoint-"));
}

describe("recordProgress", () => {
  it("persists nothing below 50%, checkpoints at 50%, and warns at 80%", () => {
    const dir = tempDir();
    try {
      const base = { runId: "run-1", budgetTotal: 100, findings: ["first clue"] };
      expect(recordProgress({ ...base, budgetUsed: 49 }, dir)?.checkpointed).toBe(false);
      expect(checkpointsFor("run-1", dir)).toEqual([]);
      const half = recordProgress({ ...base, budgetUsed: 50, state: { step: 2 } }, dir);
      expect(half).toMatchObject({ checkpointed: true, threshold: 50, warn: false });
      expect(checkpointsFor("run-1", dir)).toHaveLength(1);
      expect(recordProgress({ ...base, budgetUsed: 65 }, dir)?.checkpointed).toBe(false);
      const late = recordProgress({ ...base, budgetUsed: 80, findings: ["first clue", "second clue"] }, dir);
      expect(late).toMatchObject({ checkpointed: true, threshold: 80, warn: true });
      expect(recordProgress({ ...base, budgetUsed: 95 }, dir)?.checkpointed).toBe(false);
      const found = checkpointsFor("run-1", dir);
      expect(found).toHaveLength(2);
      expect(found[0]!.findings).toEqual(["first clue"]);
      expect(found[1]!.findings).toEqual(["first clue", "second clue"]);
      expect(latestCheckpoint("run-1", dir)?.threshold).toBe(80);
      expect(latestCheckpoint("run-1", dir)?.state).toBeNull();
      expect(latestCheckpoint("missing", dir)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("jumps straight to the 80% checkpoint when progress leaps past both thresholds", () => {
    const dir = tempDir();
    try {
      const result = recordProgress({ runId: "run-2", budgetTotal: 10, budgetUsed: 9 }, dir);
      expect(result).toMatchObject({ checkpointed: true, threshold: 80, warn: true });
      expect(checkpointsFor("run-2", dir)).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("caps findings and state, and refuses an unusable run id or budget", () => {
    const dir = tempDir();
    try {
      expect(recordProgress({ runId: "", budgetTotal: 10, budgetUsed: 5 }, dir)).toBeNull();
      expect(recordProgress({ runId: "run-3", budgetTotal: 0, budgetUsed: 0 }, dir)).toBeNull();
      expect(recordProgress({ runId: "run-3", budgetTotal: 10, budgetUsed: -1 }, dir)).toBeNull();
      const result = recordProgress({
        runId: "run-3",
        budgetTotal: 10,
        budgetUsed: 5,
        findings: Array.from({ length: 300 }, (_, i) => `finding ${i}`),
        state: { blob: "x".repeat(100_000) },
      }, dir);
      expect(result?.checkpointed).toBe(true);
      const found = checkpointsFor("run-3", dir);
      expect(found[0]!.findings).toHaveLength(200);
      expect(found[0]!.state!.length).toBeLessThanOrEqual(65_536);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("skips corrupt lines when reading back", () => {
    const dir = tempDir();
    try {
      recordProgress({ runId: "run-4", budgetTotal: 10, budgetUsed: 5 }, dir);
      appendFileSync(join(dir, "agent-checkpoints.jsonl"), "not json\n{\"runId\":\"run-4\",\"threshold\":80,\"at\":1}\n");
      expect(checkpointsFor("run-4", dir)).toHaveLength(2);
      expect(latestCheckpoint("run-4", dir)?.threshold).toBe(80);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
