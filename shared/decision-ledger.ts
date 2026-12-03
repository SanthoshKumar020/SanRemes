// GET /api/decision-ledger: decision receipts a human confirmed, newest first.
import { z } from "zod";

export const decisionReceiptStatusSchema = z.enum(["pending", "confirmed"]);
export type DecisionReceiptStatus = z.infer<typeof decisionReceiptStatusSchema>;

export const decisionReceiptSchema = z.object({
  id: z.string(),
  question: z.string(),
  ruling: z.string(),
  status: decisionReceiptStatusSchema,
  createdAt: z.number(),
  confirmedAt: z.number().nullable(),
  botId: z.string().nullable(),
  threadId: z.string().nullable(),
}).strict();
export type DecisionReceipt = z.infer<typeof decisionReceiptSchema>;

export const decisionLedgerPayloadSchema = z.object({
  now: z.number(),
  receipts: z.array(decisionReceiptSchema),
}).strict();
export type DecisionLedgerPayload = z.infer<typeof decisionLedgerPayloadSchema>;
