import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { latestReview, recordShadowReview, reviewsFor, shadowArmyBlockers, shadowPushCheck, type ShadowReview, type ShadowReviewInput } from "./shadow-army.ts";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "sanremes-shadow-"));
}

const PASS_REVIEW: ShadowReviewInput = {
  authorModelFamily: "claude",
  reviewerModelFamily: "gpt",
  verdict: "pass",
  codeRef: "abc123",
  deletedAssertions: [],
};

describe("recordShadowReview", () => {
  it("stores a review and reads it back, newest last", () => {
    const dir = tempDir();
    try {
      const review = recordShadowReview("task-1", { ...PASS_REVIEW, note: "clean" }, dir);
      expect(review).not.toBeNull();
      expect(review!.id.length).toBeGreaterThan(0);
      expect(reviewsFor("task-1", dir)).toHaveLength(1);
      expect(latestReview("task-1", dir)?.note).toBe("clean");
      expect(recordShadowReview("task-1", { ...PASS_REVIEW, verdict: "fail" }, dir)).not.toBeNull();
      expect(reviewsFor("task-1", dir)).toHaveLength(2);
      expect(latestReview("task-1", dir)?.verdict).toBe("fail");
      expect(reviewsFor("missing", dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses an unusable task id, family or verdict", () => {
    const dir = tempDir();
    try {
      expect(recordShadowReview("", PASS_REVIEW, dir)).toBeNull();
      expect(recordShadowReview("task-1", { ...PASS_REVIEW, authorModelFamily: "" }, dir)).toBeNull();
      expect(recordShadowReview("task-1", { ...PASS_REVIEW, verdict: "maybe" as "pass" }, dir)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("shadowArmyBlockers", () => {
  it("has no blockers for a task that never opted into a shadow review", () => {
    expect(shadowArmyBlockers({}, [])).toEqual([]);
    expect(shadowArmyBlockers({ shadowReviewRequired: false }, [])).toEqual([]);
  });

  it("blocks a required task with no review, a failed review, and a same-family review", () => {
    const task = { shadowReviewRequired: true };
    expect(shadowArmyBlockers(task, [])).toHaveLength(1);
    expect(shadowArmyBlockers(task, [])[0]).toContain("No second-model review");
    const failed: ShadowReview = { id: "r1", taskId: "t", authorModelFamily: "claude", reviewerModelFamily: "gpt", verdict: "fail", codeRef: "abc123", deletedAssertions: [], reviewedAt: 1, note: null };
    expect(shadowArmyBlockers(task, [failed])[0]).toContain("review failed");
    const sameFamily: ShadowReview = { ...failed, verdict: "pass", reviewerModelFamily: "Claude" };
    expect(shadowArmyBlockers(task, [sameFamily])[0]).toContain("same model family");
  });

  it("passes a different-family review of the exact code, and blocks when the code moved on", () => {
    const task = { shadowReviewRequired: true };
    const passing: ShadowReview = { id: "r1", taskId: "t", authorModelFamily: "claude", reviewerModelFamily: "gpt", verdict: "pass", codeRef: "abc123", deletedAssertions: [], reviewedAt: 1, note: null };
    expect(shadowArmyBlockers(task, [passing], "abc123")).toEqual([]);
    expect(shadowArmyBlockers(task, [passing])).toEqual([]);
    const moved = shadowArmyBlockers(task, [passing], "def456");
    expect(moved).toHaveLength(1);
    expect(moved[0]).toContain("code changed since the last passing review");
  });

  it("flags deleted test assertions even on a passing review", () => {
    const task = { shadowReviewRequired: true };
    const passing: ShadowReview = { id: "r1", taskId: "t", authorModelFamily: "claude", reviewerModelFamily: "gpt", verdict: "pass", codeRef: "abc123", deletedAssertions: ["renders the empty state", "rejects a bad token"], reviewedAt: 1, note: null };
    const blockers = shadowArmyBlockers(task, [passing], "abc123");
    expect(blockers).toHaveLength(1);
    expect(blockers[0]).toContain("deleted test assertions");
    expect(blockers[0]).toContain("renders the empty state");
  });
});

describe("shadowPushCheck", () => {
  it("allows a push only for a passing different-family review of the exact code", () => {
    const passing: ShadowReview = { id: "r1", taskId: "t", authorModelFamily: "claude", reviewerModelFamily: "gpt", verdict: "pass", codeRef: "abc123", deletedAssertions: [], reviewedAt: 1, note: null };
    expect(shadowPushCheck({ codeRef: "abc123", authorModelFamily: "claude", reviews: [passing] })).toEqual({ allowed: true, reason: null });
    expect(shadowPushCheck({ codeRef: "abc123", authorModelFamily: "claude", reviews: [] }).allowed).toBe(false);
    expect(shadowPushCheck({ codeRef: "def456", authorModelFamily: "claude", reviews: [passing] }).reason).toContain("No second-model review has passed code def456");
    expect(shadowPushCheck({ codeRef: "abc123", authorModelFamily: "gpt", reviews: [passing] }).reason).toContain("same model family");
    const flagged: ShadowReview = { ...passing, deletedAssertions: ["keeps the draft"] };
    expect(shadowPushCheck({ codeRef: "abc123", authorModelFamily: "claude", reviews: [flagged] }).reason).toContain("deleted test assertions");
  });
});
