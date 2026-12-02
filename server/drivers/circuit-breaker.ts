// Caddy reverseproxy/circuitbreaker, reimplemented in TypeScript (no Go code): a provider that fails too often
// inside a sliding window is taken out of rotation until it recovers, and one request's retries are bounded in
// total time. One breaker guards one provider instance (one apiUrl in openai-chat.ts).
export type BreakerState = "closed" | "open" | "half-open";

export interface CircuitBreakerOptions {
  /** Failures inside the window that open the breaker. */
  maxFails: number;
  /** How far back failures count toward the threshold. */
  windowMs: number;
  /** How long an open breaker refuses attempts before letting one probe through. */
  failDurationMs: number;
  /** Total time one request's retries may span (lb_try_duration). */
  tryDurationMs: number;
  now?: () => number;
}

export const CIRCUIT_BREAKER_MAX_FAILS = 5;
export const CIRCUIT_BREAKER_WINDOW_MS = 60_000;
export const CIRCUIT_BREAKER_FAIL_DURATION_MS = 30_000;
export const CIRCUIT_BREAKER_TRY_DURATION_MS = 120_000;

/** Thrown instead of calling a provider whose breaker is open: the turn fails fast so another model can take over. */
export class CircuitOpenError extends Error {
  constructor() {
    super("The model server is temporarily unavailable after repeated failures. Try again shortly.");
    this.name = "CircuitOpenError";
  }
}

export interface CircuitBreaker {
  state(): BreakerState;
  /** Whether a new attempt may start now. */
  ok(): boolean;
  /** Caddy's RecordMetric: a 5xx or a transport failure counts against the provider; anything else is a success. */
  record(status: number | "error", latencyMs: number): void;
  /** Caddy's OK(): the attempt succeeded. */
  succeed(latencyMs: number): void;
  /** Whether a request that started at `startedAt` has spent its retry budget. */
  tryExpired(startedAt: number): boolean;
  failures(): number;
}

export function createCircuitBreaker(options: CircuitBreakerOptions): CircuitBreaker {
  const now = options.now ?? Date.now;
  let failures: number[] = [];
  let openedAt: number | null = null;
  let halfOpen = false;

  const prune = (at: number) => {
    failures = failures.filter((failure) => at - failure < options.windowMs);
  };

  const state = (): BreakerState => {
    if (openedAt === null) return "closed";
    if (halfOpen) return "half-open";
    return now() - openedAt >= options.failDurationMs ? "half-open" : "open";
  };

  return {
    state,
    ok(): boolean {
      if (openedAt === null) return true;
      if (now() - openedAt < options.failDurationMs) return false;
      halfOpen = true;
      return true;
    },
    record(status: number | "error"): void {
      const at = now();
      if (status !== "error" && status < 500) {
        if (halfOpen) {
          openedAt = null;
          halfOpen = false;
          failures = [];
        }
        return;
      }
      failures.push(at);
      prune(at);
      if (failures.length >= options.maxFails) {
        openedAt = at;
        halfOpen = false;
      } else if (halfOpen) {
        openedAt = at;
        halfOpen = false;
      }
    },
    succeed(latencyMs: number): void {
      void latencyMs;
      this.record(200, latencyMs);
    },
    tryExpired(startedAt: number): boolean {
      return now() - startedAt > options.tryDurationMs;
    },
    failures(): number {
      prune(now());
      return failures.length;
    },
  };
}

export function defaultCircuitBreaker(now?: () => number): CircuitBreaker {
  return createCircuitBreaker({
    maxFails: CIRCUIT_BREAKER_MAX_FAILS,
    windowMs: CIRCUIT_BREAKER_WINDOW_MS,
    failDurationMs: CIRCUIT_BREAKER_FAIL_DURATION_MS,
    tryDurationMs: CIRCUIT_BREAKER_TRY_DURATION_MS,
    ...(now ? { now } : {}),
  });
}

/** One provider call under the breaker: refuses while open, records the outcome, and rethrows the failure. */
export async function guardedCall(breaker: CircuitBreaker, call: () => Promise<Response>): Promise<Response> {
  if (!breaker.ok()) throw new CircuitOpenError();
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await call();
  } catch (error) {
    breaker.record("error", Date.now() - startedAt);
    throw error;
  }
  if (response.ok) breaker.succeed(Date.now() - startedAt);
  else breaker.record(response.status, Date.now() - startedAt);
  return response;
}
