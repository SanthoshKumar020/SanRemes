// The review queue: tool calls the governance gate asked a person about, and delegation
// requests the delegation gate held. An ask verdict has no card channel in the harness
// process, so the call waits here instead of running; the person approves or denies it
// from the Needs you page, and the bot retries on a later turn.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { ReviewItem, ReviewItemDecision, ReviewItemKind } from "../../shared/review-queue.ts";
import { reviewItemSchema } from "../../shared/review-queue.ts";
import { writeFileAtomic } from "../atomic.ts";
import { DATA_DIR } from "../config.ts";
import { redactSecrets } from "../redact.ts";

export const REVIEW_QUEUE_FILE = "review-queue.json";

const MAX_ITEMS = 200;
const MAX_SUMMARY_CHARS = 500;

function queuePath(dataDir: string): string {
  return join(dataDir, REVIEW_QUEUE_FILE);
}

function readQueue(dataDir: string): ReviewItem[] {
  const path = queuePath(dataDir);
  if (!existsSync(path)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { items?: unknown }).items)) return [];
    return ((parsed as { items: unknown[] }).items)
      .map((item) => reviewItemSchema.safeParse(item))
      .filter((result) => result.success)
      .map((result) => result.data);
  } catch {
    return [];
  }
}

function writeQueue(dataDir: string, items: ReviewItem[]): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  writeFileAtomic(queuePath(dataDir), `${JSON.stringify({ version: 1, items }, null, 2)}\n`, { mode: 0o600 });
}

export interface EnqueueReviewInput {
  kind: ReviewItemKind;
  botId: string;
  botName?: string | null;
  threadId: string;
  tool: string;
  args?: unknown;
  rule: string;
  reason: string;
  now?: () => number;
}

function summaryOf(tool: string, args: unknown): string {
  const redacted = redactSecrets(args ?? {});
  const text = JSON.stringify(redacted) ?? "";
  const shown = text.length > MAX_SUMMARY_CHARS ? `${text.slice(0, MAX_SUMMARY_CHARS - 1)}…` : text;
  return `${tool}(${shown})`;
}

/** Files a waiting call; never throws, so a queue failure cannot take down the tool call it records. */
export function enqueueReview(input: EnqueueReviewInput, dataDir: string = DATA_DIR): ReviewItem | null {
  try {
    const items = readQueue(dataDir);
    const summary = summaryOf(input.tool, input.args);
    const existing = items.find((item) => item.decision === null && item.botId === input.botId && item.threadId === input.threadId && item.tool === input.tool && item.summary === summary);
    if (existing) return existing;
    const item: ReviewItem = {
      id: randomUUID(),
      kind: input.kind,
      createdAt: (input.now ?? Date.now)(),
      botId: input.botId,
      botName: input.botName ?? null,
      threadId: input.threadId,
      tool: input.tool,
      summary,
      rule: input.rule,
      reason: input.reason,
      decidedAt: null,
      decision: null,
    };
    const next = [item, ...items].slice(0, MAX_ITEMS);
    writeQueue(dataDir, next);
    return item;
  } catch {
    return null;
  }
}

/** Every queued item, pending first then newest decided. */
export function listReviews(dataDir: string = DATA_DIR): ReviewItem[] {
  const items = readQueue(dataDir);
  return [...items].sort((a, b) => Number(a.decision === null) - Number(b.decision === null) || b.createdAt - a.createdAt);
}

/** Records the person's answer; null when the id is unknown or already decided. */
export function decideReview(
  id: string,
  decision: ReviewItemDecision,
  dataDir: string = DATA_DIR,
  now: number = Date.now(),
): ReviewItem | null {
  const items = readQueue(dataDir);
  const item = items.find((candidate) => candidate.id === id);
  if (!item || item.decision !== null) return null;
  item.decidedAt = now;
  item.decision = decision;
  writeQueue(dataDir, items);
  return { ...item };
}
