import { api } from "@/state/store";
import type { DecisionReceipt } from "../../shared/decision-ledger";

export type { DecisionReceipt } from "../../shared/decision-ledger";

type Request = <T>(path: string, init?: RequestInit) => Promise<T>;

/** Decision receipts, pending confirmations first. */
export async function fetchDecisionLedger(request: Request = api): Promise<{ now: number; receipts: DecisionReceipt[] }> {
  return request<{ now: number; receipts: DecisionReceipt[] }>("/api/decision-ledger");
}

/** Records a decision as pending: it becomes a ruling only when the person confirms it. */
export async function recordDecision(question: string, ruling: string, request: Request = api): Promise<{ now: number; receipts: DecisionReceipt[] }> {
  return request<{ now: number; receipts: DecisionReceipt[] }>("/api/decision-ledger", {
    method: "POST",
    body: JSON.stringify({ question, ruling }),
  });
}

/** Confirms a pending receipt, making it a ruling bots reuse instead of re-asking. */
export async function confirmDecision(id: string, request: Request = api): Promise<{ now: number; receipts: DecisionReceipt[] }> {
  return request<{ now: number; receipts: DecisionReceipt[] }>(`/api/decision-ledger/${encodeURIComponent(id)}/confirm`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}
