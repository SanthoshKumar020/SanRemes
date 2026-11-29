/** The status strip: one glance at model, mode, connection and rate limit.
 * Pure model over the host's current state; the panel renders it. */

export type ConnectionState = "ok" | "working" | "error" | "offline";

export interface StatusStripInput {
  chatMode: "bot" | "direct";
  providerLabel?: string;
  model?: string;
  workMode?: string;
  permissionModeLabel?: string;
  connection: ConnectionState;
  /** Free-form status line the host already shows, when there is one. */
  statusText?: string;
  /** Epoch ms of the last 429, when one was seen. */
  lastRateLimitAt?: number | null;
  /** Seconds the last 429 said to wait, when the provider gave one. */
  retryAfterSeconds?: number | null;
  now?: number;
}

export interface RateLimitState {
  limitedUntil: number;
  retryAfterSeconds: number;
  secondsLeft: number;
  label: string;
}

export interface StatusStripModel {
  connection: ConnectionState;
  connectionLabel: string;
  modelLabel: string;
  modeLabel: string;
  rateLimit?: RateLimitState;
  /** Single line the strip shows. */
  text: string;
}

/** The Retry-After header is seconds; a missing or unparsable value is
 * unknown, not zero. */
export function parseRetryAfter(value: string | null | undefined): number | null {
  if (!value) return null;
  const seconds = Number(value.trim());
  return Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : null;
}

const CONNECTION_LABELS: Record<ConnectionState, string> = {
  ok: "Connected",
  working: "Working…",
  error: "Error",
  offline: "Offline",
};

export function statusStripModel(input: StatusStripInput): StatusStripModel {
  const now = input.now ?? Date.now();
  const modelLabel =
    input.chatMode === "direct"
      ? [input.providerLabel, input.model].filter(Boolean).join(" · ") || "Direct"
      : "Bot API";
  const modeParts = [input.chatMode === "direct" ? "Direct" : "Bot API"];
  if (input.workMode && input.workMode !== "build") modeParts.push(input.workMode);
  if (input.permissionModeLabel) modeParts.push(input.permissionModeLabel);
  const modeLabel = modeParts.join(" · ");
  let rateLimit: RateLimitState | undefined;
  if (input.lastRateLimitAt != null) {
    const retryAfter = input.retryAfterSeconds ?? 60;
    const limitedUntil = input.lastRateLimitAt + retryAfter * 1000;
    const secondsLeft = Math.max(0, Math.ceil((limitedUntil - now) / 1000));
    if (now < limitedUntil) {
      rateLimit = {
        limitedUntil,
        retryAfterSeconds: retryAfter,
        secondsLeft,
        label: `Rate limited — retry in ${secondsLeft}s`,
      };
    }
  }
  const parts = [CONNECTION_LABELS[input.connection], modelLabel, modeLabel];
  if (rateLimit) parts.push(rateLimit.label);
  if (input.statusText && input.connection !== "ok") parts.push(input.statusText);
  return {
    connection: input.connection,
    connectionLabel: CONNECTION_LABELS[input.connection],
    modelLabel,
    modeLabel,
    rateLimit,
    text: parts.join(" · "),
  };
}
