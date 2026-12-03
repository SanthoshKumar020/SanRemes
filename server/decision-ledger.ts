// The decision ledger: receipts for decisions a human confirmed, so a ruling gets
// reused instead of re-asked. A receipt starts pending and only a human confirm makes
// it a ruling; lookup answers only confirmed receipts, on the question as worded.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { DecisionReceipt } from "../shared/decision-ledger.ts";
import { decisionReceiptSchema } from "../shared/decision-ledger.ts";
import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";

export const DECISION_LEDGER_FILE = "decision-ledger.json";

const MAX_RECEIPTS = 200;
const MAX_TEXT_CHARS = 1000;

/** The question as a key: case, spacing and trailing punctuation do not make a new question. */
export function normalizeQuestion(question: string): string {
  return question.replace(/\s+/g, " ").trim().toLowerCase().replace(/[?.!]+$/, "");
}

function ledgerPath(dataDir: string): string {
  return join(dataDir, DECISION_LEDGER_FILE);
}

function readLedger(dataDir: string): DecisionReceipt[] {
  const path = ledgerPath(dataDir);
  if (!existsSync(path)) return [];
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { receipts?: unknown }).receipts)) return [];
    return ((parsed as { receipts: unknown[] }).receipts)
      .map((receipt) => decisionReceiptSchema.safeParse(receipt))
      .filter((result) => result.success)
      .map((result) => result.data);
  } catch {
    return [];
  }
}

function writeLedger(dataDir: string, receipts: DecisionReceipt[]): void {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  writeFileAtomic(ledgerPath(dataDir), `${JSON.stringify({ version: 1, receipts }, null, 2)}\n`, { mode: 0o600 });
}

export interface RecordReceiptInput {
  question: string;
  ruling: string;
  botId?: string | null;
  threadId?: string | null;
  now?: () => number;
}

/** Files a receipt as pending: it becomes a ruling only when a human confirms it. */
export function recordReceipt(input: RecordReceiptInput, dataDir: string = DATA_DIR): DecisionReceipt | null {
  const question = input.question.trim().slice(0, MAX_TEXT_CHARS);
  const ruling = input.ruling.trim().slice(0, MAX_TEXT_CHARS);
  if (!question || !ruling) return null;
  const receipts = readLedger(dataDir);
  const receipt: DecisionReceipt = {
    id: randomUUID(),
    question,
    ruling,
    status: "pending",
    createdAt: (input.now ?? Date.now)(),
    confirmedAt: null,
    botId: input.botId ?? null,
    threadId: input.threadId ?? null,
  };
  writeLedger(dataDir, [receipt, ...receipts].slice(0, MAX_RECEIPTS));
  return receipt;
}

/** A human confirms the receipt: from here on it is a ruling. Null when unknown or already confirmed. */
export function confirmReceipt(id: string, dataDir: string = DATA_DIR, now: number = Date.now()): DecisionReceipt | null {
  const receipts = readLedger(dataDir);
  const receipt = receipts.find((candidate) => candidate.id === id);
  if (!receipt || receipt.status !== "pending") return null;
  receipt.status = "confirmed";
  receipt.confirmedAt = now;
  writeLedger(dataDir, receipts);
  return { ...receipt };
}

/** Every receipt, pending first then newest confirmed. */
export function listReceipts(dataDir: string = DATA_DIR): DecisionReceipt[] {
  const receipts = readLedger(dataDir);
  return [...receipts].sort((a, b) => Number(a.status === "pending") - Number(b.status === "pending") || b.createdAt - a.createdAt);
}

/** The confirmed ruling for this question as worded, if the person confirmed one. */
export function findRuling(question: string, dataDir: string = DATA_DIR): DecisionReceipt | null {
  const wanted = normalizeQuestion(question);
  if (!wanted) return null;
  return readLedger(dataDir).find((receipt) => receipt.status === "confirmed" && normalizeQuestion(receipt.question) === wanted) ?? null;
}
