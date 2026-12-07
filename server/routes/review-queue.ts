// GET /api/review-queue lists what waits on the person; POST /api/review-queue/<id>/approve
// and /deny records their answer. An approved call is not re-run here: the bot retries it
// on a later turn, and the queue is the record of what was asked and answered.
import { decideReview, listReviews } from "../with-human/review-queue.ts";
import type { ReviewItemDecision } from "../../shared/review-queue.ts";
import { PASS, type RouteHandler } from "./table.ts";

const DECIDE = /^\/api\/review-queue\/([\w-]{1,128})\/(approve|deny)$/;

export function createReviewQueueRoutes(): RouteHandler {
  return async ({ res, path, method, json }) => {
    if (path === "/api/review-queue" && method === "GET") {
      return json(res, 200, { now: Date.now(), items: listReviews() });
    }
    const match = DECIDE.exec(path);
    if (!match) return PASS;
    if (method !== "POST") return json(res, 405, { error: "Use POST." });
    const decision: ReviewItemDecision = match[2] === "approve" ? "approved" : "denied";
    const decided = decideReview(match[1]!, decision);
    if (!decided) return json(res, 404, { error: "No waiting review with that id." });
    return json(res, 200, { now: Date.now(), items: listReviews() });
  };
}
