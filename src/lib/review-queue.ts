import { api } from "@/state/store";
import type { ReviewItem, ReviewItemDecision } from "../../shared/review-queue";

export type { ReviewItem, ReviewItemDecision } from "../../shared/review-queue";

type Request = <T>(path: string, init?: RequestInit) => Promise<T>;

/** Tool calls and delegation requests a person has to answer before they run. */
export async function fetchReviewQueue(request: Request = api): Promise<{ now: number; items: ReviewItem[] }> {
  return request<{ now: number; items: ReviewItem[] }>("/api/review-queue");
}

/** Answers one waiting review; the tool runs only on approve. */
export async function decideReview(id: string, decision: "approve" | "deny", request: Request = api): Promise<{ now: number; items: ReviewItem[] }> {
  return request<{ now: number; items: ReviewItem[] }>(`/api/review-queue/${encodeURIComponent(id)}/${decision}`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}
