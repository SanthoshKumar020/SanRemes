// Speed layer for the next-agent / Skydive-style supervisor.
//
// Where latency actually lives (measured, scripts/bench-next-agent-speed.ts):
// model round trips, executor steps, process spawns and sequential I/O —
// not intent parsing (microseconds). So this module attacks round trips:
// instant local answers, speculative prep on partial transcripts, parallel
// independent tool calls, singleflight + TTL caching, hedged free-model
// calls, and a router that picks the fastest measured free provider.
// Safety invariant: speculation and hedging only ever touch reversible or
// read-only work. Send/delete/order/pay/call never speculate, never hedge,
// and still pass the permission gate on the final transcript.
import { performance } from "node:perf_hooks";

// --- Latency profiler: spans with p50/p95, measured only, never estimated ---
export class LatencyProfiler {
  private samples = new Map<string, number[]>();
  record(name: string, ms: number): void {
    if (!(ms >= 0)) return;
    const list = this.samples.get(name) ?? [];
    list.push(ms);
    if (list.length > 500) list.splice(0, list.length - 500);
    this.samples.set(name, list);
  }
  async span<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const t0 = performance.now();
    try { return await fn(); } finally { this.record(name, performance.now() - t0); }
  }
  stats(name: string): { n: number; p50Ms: number; p95Ms: number; meanMs: number } | null {
    const list = this.samples.get(name);
    if (!list?.length) return null;
    const s = [...list].sort((a, b) => a - b);
    const pick = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
    return { n: s.length, p50Ms: pick(0.5), p95Ms: pick(0.95),
      meanMs: s.reduce((a, b) => a + b, 0) / s.length };
  }
  all(): Record<string, ReturnType<LatencyProfiler["stats"]>> {
    return Object.fromEntries([...this.samples.keys()].map((k) => [k, this.stats(k)]));
  }
}
export const profiler = new LatencyProfiler();

// --- TTL LRU cache + singleflight: one in-flight call per key, shared ---
export class TtlCache<V> {
  private map = new Map<string, { value: V; expiresAt: number }>();
  private inflight = new Map<string, Promise<V>>();
  private ttlMs: number;
  private maxEntries: number;
  constructor(ttlMs: number, maxEntries = 256) { this.ttlMs = ttlMs; this.maxEntries = maxEntries; }
  get(key: string, nowMs = Date.now()): V | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (nowMs > hit.expiresAt) { this.map.delete(key); return undefined; }
    this.map.delete(key); this.map.set(key, hit); // LRU touch
    return hit.value;
  }
  set(key: string, value: V, nowMs = Date.now()): void {
    this.map.delete(key);
    this.map.set(key, { value, expiresAt: nowMs + this.ttlMs });
    while (this.map.size > this.maxEntries) this.map.delete(this.map.keys().next().value!);
  }
  /** Concurrent callers for one key share a single underlying call. */
  async through(key: string, fn: () => Promise<V>): Promise<V> {
    const cached = this.get(key);
    if (cached !== undefined) return cached;
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const promise = fn().then((value) => { this.set(key, value); return value; })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }
  get size(): number { return this.map.size; }
}

// --- Parallel independent calls with a concurrency cap ---
export async function parallelMap<T, R>(items: T[], limit: number,
  fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = Array.from({ length: items.length });
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return out;
}

// --- DAG batch executor: independent steps run in parallel, dependents wait.
// One model round trip can return the whole batch; execution overlaps I/O.
export interface BatchStep<R = unknown> {
  id: string;
  dependsOn?: string[];
  run: (results: ReadonlyMap<string, R>) => Promise<R>;
}
export async function runBatch<R>(steps: BatchStep<R>[], limit = 8): Promise<Map<string, R>> {
  const results = new Map<string, R>();
  const remaining = new Map(steps.map((s) => [s.id, s]));
  while (remaining.size) {
    const ready = [...remaining.values()]
      .filter((s) => (s.dependsOn ?? []).every((d) => results.has(d)));
    if (!ready.length) throw new Error("batch cycle or unknown dependency");
    await parallelMap(ready, limit, async (step) => {
      results.set(step.id, await step.run(results));
      remaining.delete(step.id);
    });
  }
  return results;
}

// --- Hedged call: start the backup only if the primary is slow.
// For free/read-only model calls only; the loser is abandoned, and callers
// must pass an AbortSignal-aware fn for real cancellation.
export async function hedged<T>(primary: (signal: AbortSignal) => Promise<T>,
  backup: (signal: AbortSignal) => Promise<T>, hedgeAfterMs: number): Promise<{ value: T; winner: "primary" | "backup" }> {
  const controllers = [new AbortController(), new AbortController()];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const primaryP = primary(controllers[0]!.signal)
    .then((value) => ({ value, winner: "primary" as const }));
  const backupP = new Promise<{ value: T; winner: "backup" }>((resolve, reject) => {
    timer = setTimeout(() => {
      backup(controllers[1]!.signal).then((value) => resolve({ value, winner: "backup" }), reject);
    }, hedgeAfterMs);
  });
  try {
    const winner = await Promise.race([primaryP, backupP]);
    controllers[winner.winner === "primary" ? 1 : 0]!.abort();
    return winner;
  } finally { clearTimeout(timer); }
}

// --- Fastest-free model routing from measured latency (EWMA), not claims ---
export interface RouteCandidate { provider: string; model: string; cost: "local" | "free" | "paid" }
export class FastestFreeRouter {
  private ewma = new Map<string, { ms: number; n: number; failures: number }>();
  private candidates: RouteCandidate[];
  constructor(candidates: RouteCandidate[]) { this.candidates = candidates; }
  record(provider: string, ms: number, ok = true): void {
    const cur = this.ewma.get(provider) ?? { ms, n: 0, failures: 0 };
    cur.ms = cur.n === 0 ? ms : cur.ms * 0.7 + ms * 0.3;
    cur.n += 1;
    if (!ok) cur.failures += 1;
    this.ewma.set(provider, cur);
  }
  /** Local first; then fastest measured free provider that is available.
   * Unmeasured providers keep declaration order behind measured ones only
   * when a measured one exists — cold start still explores in order. */
  pick(available: string[]): RouteCandidate | null {
    const free = this.candidates.filter((c) => c.cost === "free" && available.includes(c.provider));
    if (!free.length) return null;
    const scored = free.map((c, i) => {
      const s = this.ewma.get(c.provider);
      // Failure penalty: a fast-but-flaky provider loses to a steady one.
      // Expected latency including retries: ms / success-rate.
      const score = s ? s.ms / Math.max(0.05, 1 - s.failures / Math.max(1, s.n)) : Number.POSITIVE_INFINITY;
      return { c, i, score };
    }).sort((a, b) => a.score - b.score || a.i - b.i);
    return scored[0]!.c;
  }
  stats(): Record<string, { ewmaMs: number; n: number; failures: number }> {
    return Object.fromEntries([...this.ewma].map(([k, v]) => [k, { ewmaMs: v.ms, n: v.n, failures: v.failures }]));
  }
}

// --- Streaming partials: commit reversible prep early, once intent is stable.
// A partial that keeps changing intent is noise; two agreeing partials (or a
// long enough transcript) is a signal. Dangerous intents never early-commit.
const DANGEROUS = /\b(send|anupu|anuppu|delete|azhi|order|buy|vaangu|pay|payment|seluthu|call|post|publish|upload)\b/i;
export class PartialStabilizer {
  private lastIntent = "";
  private agreeCount = 0;
  private committed = "";
  /** Returns the intent to prepare now, or null to keep listening. */
  feed(transcript: string, intent: string): string | null {
    if (DANGEROUS.test(transcript)) { this.reset(); return null; }
    if (intent === this.lastIntent) this.agreeCount += 1;
    else { this.lastIntent = intent; this.agreeCount = 1; }
    const stable = this.agreeCount >= 2 || transcript.trim().split(/\s+/).length >= 6;
    if (!stable || this.committed === intent) return null;
    this.committed = intent;
    return intent;
  }
  reset(): void { this.lastIntent = ""; this.agreeCount = 0; this.committed = ""; }
}

// --- Speculative prefetch: warm reversible prep while the user still talks.
// Keyed by intent; a changed final transcript cancels stale speculation.
export class SpeculativePrefetch {
  private pending = new Map<string, { promise: Promise<unknown>; controller: AbortController }>();
  private done = new Map<string, unknown>();
  speculate<T>(key: string, fn: (signal: AbortSignal) => Promise<T>): void {
    if (this.pending.has(key) || this.done.has(key)) return;
    const controller = new AbortController();
    const promise = fn(controller.signal)
      .then((value) => { this.done.set(key, value); return value; })
      .catch(() => undefined)
      .finally(() => this.pending.delete(key));
    this.pending.set(key, { promise, controller });
  }
  /** Final transcript arrived: keep only the matching speculation. */
  async claim<T>(key: string): Promise<T | undefined> {
    for (const [k, entry] of this.pending) if (k !== key) entry.controller.abort();
    this.pending.clear();
    if (this.done.has(key)) { const v = this.done.get(key) as T; this.done.delete(key); return v; }
    return undefined;
  }
  cancelAll(): void {
    for (const entry of this.pending.values()) entry.controller.abort();
    this.pending.clear(); this.done.clear();
  }
  get size(): number { return this.pending.size + this.done.size; }
}
