// Shadow Army: a second model family must PASS the exact code before a task card
// closes. This is the gate, not the reviewer: it consumes verdicts recorded by
// whatever runs the second-model review (a review skill, the person, a later
// ship-review wiring) and blocks the close until a passing verdict from a different
// model family exists for the exact code, with no deleted test assertions flagged.
// It also asks before a push of unreviewed code. Tasks opt in per task, the way Rung
// opts in per approved test: a task with shadowReviewRequired unset closes as before.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

export const SHADOW_ARMY_FILE = "shadow-army.json";

export interface ShadowReview {
  id: string;
  taskId: string;
  authorModelFamily: string;
  reviewerModelFamily: string;
  verdict: "pass" | "fail";
  codeRef: string | null;
  deletedAssertions: string[];
  reviewedAt: number;
  note: string | null;
}

export interface ShadowReviewInput {
  authorModelFamily: string;
  reviewerModelFamily: string;
  verdict: "pass" | "fail";
  codeRef?: string;
  deletedAssertions?: string[];
  note?: string;
}

const MAX_REVIEWS_PER_TASK = 20;
const MAX_ASSERTIONS = 50;

function shadowPath(dataDir: string): string {
  return join(dataDir, SHADOW_ARMY_FILE);
}

function validId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128;
}

function readReviews(dataDir: string): Map<string, ShadowReview[]> {
  const path = shadowPath(dataDir);
  const reviews = new Map<string, ShadowReview[]>();
  if (!existsSync(path)) return reviews;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return reviews;
    const tasks = (parsed as { tasks?: unknown }).tasks;
    if (!tasks || typeof tasks !== "object" || Array.isArray(tasks)) return reviews;
    for (const [taskId, value] of Object.entries(tasks as Record<string, unknown>)) {
      if (!Array.isArray(value)) continue;
      const kept: ShadowReview[] = [];
      for (const entry of value) {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
        const review = entry as Record<string, unknown>;
        if (typeof review.id !== "string" || typeof review.authorModelFamily !== "string" || typeof review.reviewerModelFamily !== "string") continue;
        if (review.verdict !== "pass" && review.verdict !== "fail") continue;
        kept.push({
          id: review.id,
          taskId,
          authorModelFamily: review.authorModelFamily,
          reviewerModelFamily: review.reviewerModelFamily,
          verdict: review.verdict,
          codeRef: typeof review.codeRef === "string" ? review.codeRef : null,
          deletedAssertions: Array.isArray(review.deletedAssertions)
            ? review.deletedAssertions.filter((name): name is string => typeof name === "string").slice(0, MAX_ASSERTIONS)
            : [],
          reviewedAt: typeof review.reviewedAt === "number" ? review.reviewedAt : 0,
          note: typeof review.note === "string" ? review.note : null,
        });
      }
      if (kept.length) reviews.set(taskId, kept.slice(-MAX_REVIEWS_PER_TASK));
    }
  } catch {
    return reviews;
  }
  return reviews;
}

function writeReviews(dataDir: string, reviews: Map<string, ShadowReview[]>): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const tasks: Record<string, ShadowReview[]> = {};
  for (const [taskId, entries] of [...reviews.entries()].sort((a, b) => a[0].localeCompare(b[0]))) tasks[taskId] = entries;
  writeFileAtomic(shadowPath(dataDir), `${JSON.stringify({ version: 1, tasks }, null, 2)}\n`, { mode: 0o600 });
}

/** Every recorded review for one task, oldest first. */
export function reviewsFor(taskId: string, dataDir: string = DATA_DIR): ShadowReview[] {
  if (!validId(taskId)) return [];
  return readReviews(dataDir).get(taskId) ?? [];
}

/** The newest recorded review for one task, or null when none exists. */
export function latestReview(taskId: string, dataDir: string = DATA_DIR): ShadowReview | null {
  const reviews = reviewsFor(taskId, dataDir);
  return reviews.length ? reviews[reviews.length - 1]! : null;
}

/**
 * Records a second-model verdict for a task. False when the task id, the model
 * families or the verdict are not usable.
 */
export function recordShadowReview(taskId: string, input: ShadowReviewInput, dataDir: string = DATA_DIR): ShadowReview | null {
  if (!validId(taskId)) return null;
  const author = typeof input.authorModelFamily === "string" ? input.authorModelFamily.trim() : "";
  const reviewer = typeof input.reviewerModelFamily === "string" ? input.reviewerModelFamily.trim() : "";
  if (!author || author.length > 128 || !reviewer || reviewer.length > 128) return null;
  if (input.verdict !== "pass" && input.verdict !== "fail") return null;
  const codeRef = typeof input.codeRef === "string" && input.codeRef.length > 0 && input.codeRef.length <= 256 ? input.codeRef : null;
  const deletedAssertions = Array.isArray(input.deletedAssertions)
    ? [...new Set(input.deletedAssertions.filter((name) => typeof name === "string" && name.length > 0 && name.length <= 200))].slice(0, MAX_ASSERTIONS)
    : [];
  const review: ShadowReview = {
    id: randomUUID(),
    taskId,
    authorModelFamily: author,
    reviewerModelFamily: reviewer,
    verdict: input.verdict,
    codeRef,
    deletedAssertions,
    reviewedAt: Date.now(),
    note: typeof input.note === "string" && input.note.length <= 500 ? input.note : null,
  };
  const reviews = readReviews(dataDir);
  reviews.set(taskId, [...(reviews.get(taskId) ?? []), review].slice(-MAX_REVIEWS_PER_TASK));
  writeReviews(dataDir, reviews);
  return review;
}

/**
 * Why a task card cannot close yet: empty when a passing review from a different
 * model family covers the exact code with no deleted assertions flagged. A task
 * that never opted into a shadow review has no blockers. When the caller passes the
 * code's current ref, a review of anything else does not count.
 */
export function shadowArmyBlockers(
  task: { shadowReviewRequired?: boolean },
  reviews: ShadowReview[],
  codeRef?: string,
): string[] {
  if (!task.shadowReviewRequired) return [];
  const blockers: string[] = [];
  const latest = reviews.length ? reviews[reviews.length - 1]! : null;
  if (!latest) {
    return ["No second-model review has been recorded for this task: a different model family must pass the code before it closes."];
  }
  if (latest.verdict !== "pass") {
    blockers.push(`The second-model review failed (${latest.reviewerModelFamily}): fix what it found and get a passing review before closing.`);
  }
  if (latest.reviewerModelFamily.toLowerCase() === latest.authorModelFamily.toLowerCase()) {
    blockers.push(`The review came from ${latest.reviewerModelFamily}, the same model family that wrote the code; a different family must pass it.`);
  }
  if (latest.verdict === "pass" && codeRef !== undefined && latest.codeRef !== codeRef) {
    blockers.push(`The code changed since the last passing review (reviewed ${latest.codeRef ?? "an unlabelled version"}, now ${codeRef}): get the new code passed before closing.`);
  }
  if (latest.deletedAssertions.length > 0) {
    blockers.push(`The review flags deleted test assertions: ${latest.deletedAssertions.join(", ")}. Restore them or get the deletion itself passed before closing.`);
  }
  return blockers;
}

export interface ShadowPushCheck {
  allowed: boolean;
  reason: string | null;
}

/**
 * Whether code may be pushed: only a passing review from a different model family,
 * for this exact code ref, with no deleted assertions flagged. No live push call-site
 * in this tree carries a task or code ref yet — the gate is here for that wiring.
 */
export function shadowPushCheck(input: { codeRef: string; authorModelFamily: string; reviews: ShadowReview[] }): ShadowPushCheck {
  const passing = input.reviews.filter((review) =>
    review.verdict === "pass" &&
    review.codeRef === input.codeRef &&
    review.reviewerModelFamily.toLowerCase() !== input.authorModelFamily.toLowerCase());
  if (passing.length === 0) {
    const any = input.reviews.find((review) => review.codeRef === input.codeRef);
    if (!any) return { allowed: false, reason: `No second-model review has passed code ${input.codeRef}: get a different model family to pass it before pushing.` };
    if (any.verdict !== "pass") return { allowed: false, reason: `The second-model review of ${input.codeRef} failed: fix what it found before pushing.` };
    return { allowed: false, reason: `The review of ${input.codeRef} came from ${any.reviewerModelFamily}, the same model family that wrote the code: a different family must pass it before pushing.` };
  }
  const flagged = passing.find((review) => review.deletedAssertions.length > 0);
  if (flagged) {
    return { allowed: false, reason: `The passing review of ${input.codeRef} flags deleted test assertions: ${flagged.deletedAssertions.join(", ")}. Restore them before pushing.` };
  }
  return { allowed: true, reason: null };
}
