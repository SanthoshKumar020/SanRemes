// GET /api/review-queue: tool calls the governance gate asked a person about, and delegation
// requests the delegation gate held, waiting for a human answer instead of running.
import { z } from "zod";

export const reviewItemKindSchema = z.enum(["tool-ask", "delegation"]);
export type ReviewItemKind = z.infer<typeof reviewItemKindSchema>;

export const reviewItemDecisionSchema = z.enum(["approved", "denied"]);
export type ReviewItemDecision = z.infer<typeof reviewItemDecisionSchema>;

export const reviewItemSchema = z.object({
  id: z.string(),
  kind: reviewItemKindSchema,
  createdAt: z.number(),
  botId: z.string(),
  botName: z.string().nullable(),
  threadId: z.string(),
  tool: z.string(),
  summary: z.string(),
  rule: z.string(),
  reason: z.string(),
  decidedAt: z.number().nullable(),
  decision: reviewItemDecisionSchema.nullable(),
}).strict();
export type ReviewItem = z.infer<typeof reviewItemSchema>;

export const reviewQueuePayloadSchema = z.object({
  now: z.number(),
  items: z.array(reviewItemSchema),
}).strict();
export type ReviewQueuePayload = z.infer<typeof reviewQueuePayloadSchema>;
