import { api } from "@/state/store";

/** The token and cost dashboard reads what the usage ledger already records:
 * the grouped /api/usage summary for tokens and cost, and the trace totals
 * for token speed. Nothing here meters anything new. */

export interface CostGroup {
  key: string;
  label: string;
  turns: number;
  input: number;
  output: number;
  cachedInput: number;
  costUsd: number | null;
  unpriced: number;
}

export interface UsageSummaryResponse {
  from: string;
  to: string;
  groupBy: string;
  groups: CostGroup[];
  total: CostGroup;
}

export interface TraceSession {
  id: string;
  title: string;
  startedAt: number;
  endedAt: number;
  running: boolean;
  timed: boolean;
  durationMs: number;
  tokens: number;
  input: number;
  output: number;
  costUsd: number | null;
}

export interface TraceTotals {
  durationMs: number;
  costUsd: number | null;
  tokens: number;
  input: number;
  output: number;
}

export interface TraceListResponse {
  from: string;
  to: string;
  totals: TraceTotals;
  roots: TraceSession[];
}

type Request = <T>(path: string, init?: RequestInit) => Promise<T>;

/** This month's grouped usage: the summary endpoint defaults to the current
 * month when no range is given. */
export async function fetchUsageSummary(request: Request = api): Promise<UsageSummaryResponse> {
  return request<UsageSummaryResponse>("/api/usage?groupBy=day");
}

/** The period's traces, newest first: each root is one session, with its own
 * tokens, cost and timed duration. */
export async function fetchTraceList(request: Request = api): Promise<TraceListResponse> {
  return request<TraceListResponse>("/api/usage/traces?limit=100");
}

/** Output tokens per second over the timed work, or null when nothing timed
 * was recorded yet. */
export function tokenSpeedOf(input: { output: number; durationMs: number }): number | null {
  if (!(input.durationMs > 0) || !(input.output > 0)) return null;
  return input.output / (input.durationMs / 1000);
}

/** One session's speed, or null when that session has no timed duration. */
export function sessionSpeed(session: Pick<TraceSession, "output" | "durationMs" | "timed">): number | null {
  if (!session.timed) return null;
  return tokenSpeedOf(session);
}

export function formatSpeed(tokensPerSecond: number | null): string | null {
  if (tokensPerSecond === null) return null;
  return tokensPerSecond >= 100 ? `${Math.round(tokensPerSecond)} tok/s` : `${tokensPerSecond.toFixed(1)} tok/s`;
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}m ${String(total % 60).padStart(2, "0")}s`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

/** The dashboard's numbers from the two ledger reads: period totals, the
 * overall speed, and the sessions newest first. */
export function costDashboardOf(summary: UsageSummaryResponse, traces: TraceListResponse): {
  total: CostGroup;
  days: CostGroup[];
  sessions: TraceSession[];
  speed: number | null;
} {
  return {
    total: summary.total,
    days: summary.groups,
    sessions: [...traces.roots].sort((a, b) => b.startedAt - a.startedAt),
    speed: tokenSpeedOf(traces.totals),
  };
}
