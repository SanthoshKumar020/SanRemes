// Langfuse Cloud latency traces: one masked trace per booked turn, so the person can see how long turns take and
// what they cost in tokens. Nothing is recorded unless the person turns it on in Settings and saves their own
// Langfuse keys; a trace never holds message text, a prompt, a file name, a bot name or an email. The sender never
// throws and never blocks the turn: a failed send is dropped silently.
import { Buffer } from "node:buffer";

import type { UsageRow } from "./usage-ledger.ts";

export interface LangfuseConfig {
  enabled?: boolean;
  publicKey?: string;
  secretKey?: string;
  url?: string;
}

/** One booked turn, reduced to what a latency trace needs. */
export interface LangfuseTurnEvent {
  turnId: string;
  startedAt: string;
  endedAt: string;
  driver: string;
  model: string;
  input: number;
  output: number;
  cachedInput?: number;
  costUsd?: number | null;
  trigger: string;
}

export const LANGFUSE_CLOUD_URL = "https://cloud.langfuse.com";

/** The only prompt and output content a trace ever carries: the words are withheld by design. */
export const LANGFUSE_MASKED = "[masked]";

const SEND_TIMEOUT_MS = 5_000;

export function langfuseEnabled(config: LangfuseConfig | undefined): boolean {
  return config?.enabled === true && Boolean(config.publicKey?.trim()) && Boolean(config.secretKey?.trim());
}

/** The ingestion endpoint for the configured host, or null when the host is not a plain http(s) address. */
export function langfuseEndpoint(config: LangfuseConfig | undefined): string | null {
  const raw = config?.url?.trim() || LANGFUSE_CLOUD_URL;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  return `${parsed.origin}/api/public/ingestion`;
}

/** The trace and its generation observation. The generation's input and output are the masked constant, never text. */
export function buildLangfuseBatch(event: LangfuseTurnEvent): Array<Record<string, unknown>> {
  const start = Date.parse(event.startedAt);
  const end = Date.parse(event.endedAt);
  const startedAt = Number.isFinite(start) ? new Date(start).toISOString() : new Date().toISOString();
  const endedAt = Number.isFinite(end) && end >= start ? new Date(end).toISOString() : startedAt;
  const metadata: Record<string, unknown> = {
    driver: event.driver,
    model: event.model,
    trigger: event.trigger,
    inputTokens: event.input,
    outputTokens: event.output,
    ...(event.cachedInput !== undefined ? { cachedInputTokens: event.cachedInput } : {}),
    ...(event.costUsd !== undefined && event.costUsd !== null ? { costUsd: event.costUsd } : {}),
  };
  return [
    { type: "trace-create", id: event.turnId, name: "sanremes-turn", timestamp: startedAt, metadata },
    {
      type: "generation-create",
      id: `${event.turnId}-generation`,
      traceId: event.turnId,
      name: "sanremes-turn",
      startTime: startedAt,
      endTime: endedAt,
      model: event.model,
      usage: { input: event.input, output: event.output },
      metadata: { driver: event.driver, trigger: event.trigger },
      input: LANGFUSE_MASKED,
      output: LANGFUSE_MASKED,
    },
  ];
}

/** A booked usage row as a trace event, or null when the row carries no turn to trace. Only the trigger's kind is
 * kept: triggerKey would name the person (a user trigger carries their email), and a trace never names anyone. */
export function langfuseTurnEvent(row: UsageRow): LangfuseTurnEvent | null {
  if (!row.turnId) return null;
  return {
    turnId: row.turnId,
    startedAt: row.startedAt ?? row.at,
    endedAt: row.endedAt ?? row.at,
    driver: row.driverKind,
    model: row.model,
    input: row.input,
    output: row.output,
    ...(row.cachedInput !== undefined ? { cachedInput: row.cachedInput } : {}),
    costUsd: row.costUsd ?? null,
    trigger: row.trigger.kind,
  };
}

/** Sends one turn's trace. False when tracing is off, the row has no turn, the host is unusable, or the send fails. */
export async function recordLangfuseTurn(
  config: LangfuseConfig | undefined,
  row: UsageRow,
  send: typeof fetch = fetch,
): Promise<boolean> {
  if (!langfuseEnabled(config)) return false;
  const event = langfuseTurnEvent(row);
  const endpoint = event ? langfuseEndpoint(config) : null;
  if (!event || !endpoint) return false;
  const publicKey = config?.publicKey?.trim() ?? "";
  const secretKey = config?.secretKey?.trim() ?? "";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const response = await send(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Basic ${Buffer.from(`${publicKey}:${secretKey}`).toString("base64")}`,
      },
      body: JSON.stringify({ batch: buildLangfuseBatch(event) }),
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
