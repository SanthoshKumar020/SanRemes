/** Client for the SanRemes Bot API: the same public hooks route the Telegram and
 * WhatsApp bridges use. The key is never logged; errors carry a machine-readable
 * code so the caller can explain the fix instead of printing the key. */

export interface BotApiConfig {
  baseUrl: string;
  botId: string;
  key: string;
}

export type BotApiResult =
  | { kind: "reply"; reply: string; thread: string }
  | { kind: "working"; thread: string }
  | { kind: "needs_approval"; thread: string };

export type BotApiErrorCode =
  | "unreachable"
  | "invalid_key"
  | "api_off"
  | "no_such_bot"
  | "no_such_thread"
  | "busy"
  | "rate_limited"
  | "could_not_answer"
  | "bad_request"
  | "http_error";

export class BotApiError extends Error {
  readonly code: BotApiErrorCode;
  readonly httpStatus?: number;
  constructor(code: BotApiErrorCode, message: string, httpStatus?: number) {
    super(message);
    this.name = "BotApiError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

/** Mirrors the server's BOT_API_MAX_MESSAGE_CHARS (server/bot-api.ts). */
export const MAX_MESSAGE_CHARS = 20_000;
/** Seconds the POST waits for a reply before the server answers "working". */
export const DEFAULT_WAIT_SECONDS = 45;
/** How often a "working" thread is polled for its reply. */
export const POLL_INTERVAL_MS = 2_000;
/** How long polling continues before reporting the turn as still working. */
export const POLL_TIMEOUT_MS = 5 * 60_000;

export function messagesEndpoint(config: BotApiConfig): string {
  const base = config.baseUrl.replace(/\/+$/, "");
  return `${base}/hooks/api/bots/${encodeURIComponent(config.botId)}/messages`;
}

type RawReply = {
  reply?: unknown;
  thread?: unknown;
  status?: unknown;
  error?: unknown;
};

function parseReply(body: unknown): BotApiResult {
  const raw = (body ?? {}) as RawReply;
  const thread = typeof raw.thread === "string" ? raw.thread : "";
  if (typeof raw.reply === "string") return { kind: "reply", reply: raw.reply, thread };
  if (raw.status === "needs_approval") return { kind: "needs_approval", thread };
  return { kind: "working", thread };
}

function httpError(status: number, body: unknown): BotApiError {
  const raw = (body ?? {}) as RawReply;
  const detail = typeof raw.error === "string" && raw.error ? raw.error : `The Bot API answered ${status}.`;
  switch (status) {
    case 401:
      return new BotApiError("invalid_key", "The Bot API key was rejected. Set the key from the bot's Bot API card again.", 401);
    case 403:
      return new BotApiError("api_off", detail, 403);
    case 404:
      return new BotApiError("no_such_bot", "No bot with that ID, or the Bot API is off for it.", 404);
    case 409:
      return new BotApiError("busy", "The bot is busy. Wait a moment and send again.", 409);
    case 429:
      return new BotApiError("rate_limited", "Too many calls: this key takes 10 a minute. Wait a minute and send again.", 429);
    case 502:
      return new BotApiError("could_not_answer", detail, 502);
    default:
      return new BotApiError(status >= 400 && status < 500 ? "bad_request" : "http_error", detail, status);
  }
}

async function requestJson(url: string, init: RequestInit, timeoutMs: number): Promise<{ status: number; body: unknown }> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new BotApiError("unreachable", "The Bot API did not answer in time. Check that SanRemes is running.");
    }
    throw new BotApiError("unreachable", "Could not reach SanRemes. Open the desktop app, or run pnpm sanremes serve from the repo.");
  }
  const body: unknown = await response.json().catch(() => null);
  return { status: response.status, body };
}

/**
 * Whether the local server answers at all. A GET with no thread is not a real
 * call: the server answers 404 "no such thread" once the key and the Bot API
 * are good, which still proves it is up.
 */
export async function probe(config: BotApiConfig): Promise<
  | { reachable: true; auth: "ok" | "invalid_key" | "api_off"; httpStatus: number }
  | { reachable: false }
> {
  let response: Response;
  try {
    response = await fetch(messagesEndpoint(config), {
      method: "GET",
      headers: { Authorization: `Bearer ${config.key}` },
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    return { reachable: false };
  }
  if (response.status === 401) return { reachable: true, auth: "invalid_key", httpStatus: 401 };
  if (response.status === 403) return { reachable: true, auth: "api_off", httpStatus: 403 };
  return { reachable: true, auth: "ok", httpStatus: response.status };
}

export async function sendMessage(
  config: BotApiConfig,
  message: string,
  opts: { thread?: string; waitSeconds?: number } = {},
): Promise<BotApiResult> {
  const body: Record<string, unknown> = { message, wait: opts.waitSeconds ?? DEFAULT_WAIT_SECONDS };
  if (opts.thread) body.thread = opts.thread;
  const { status, body: raw } = await requestJson(
    messagesEndpoint(config),
    {
      method: "POST",
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    (opts.waitSeconds ?? DEFAULT_WAIT_SECONDS) * 1000 + 15_000,
  );
  if (status === 200 || status === 202) return parseReply(raw);
  throw httpError(status, raw);
}

/** One status read of a thread the API opened. */
export async function pollThread(config: BotApiConfig, thread: string): Promise<BotApiResult> {
  const url = `${messagesEndpoint(config)}?thread=${encodeURIComponent(thread)}`;
  const { status, body: raw } = await requestJson(
    url,
    { method: "GET", headers: { Authorization: `Bearer ${config.key}` } },
    10_000,
  );
  if (status === 200 || status === 202) return parseReply(raw);
  if (status === 404) throw new BotApiError("no_such_thread", "That conversation is gone. Start a new chat.", 404);
  throw httpError(status, raw);
}

/**
 * Follows a "working" thread until it answers, asks for approval, or the
 * timeout passes. Polls are GETs, so they do not spend the key's 10-a-minute
 * call allowance.
 */
export async function waitForReply(
  config: BotApiConfig,
  thread: string,
  opts: { pollIntervalMs?: number; timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<BotApiResult | { kind: "still_working"; thread: string }> {
  const interval = opts.pollIntervalMs ?? POLL_INTERVAL_MS;
  const deadline = Date.now() + (opts.timeoutMs ?? POLL_TIMEOUT_MS);
  for (;;) {
    if (opts.signal?.aborted) return { kind: "still_working", thread };
    const result = await pollThread(config, thread);
    if (result.kind !== "working") return result;
    if (Date.now() >= deadline) return { kind: "still_working", thread };
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}
