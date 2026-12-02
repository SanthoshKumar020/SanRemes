import { describe, expect, it } from "vitest";

import {
  CircuitOpenError,
  createCircuitBreaker,
  defaultCircuitBreaker,
  guardedCall,
  type CircuitBreakerOptions,
} from "./circuit-breaker.ts";

function clock() {
  let at = 0;
  return { now: () => at, advance: (ms: number) => { at += ms; } };
}

const opts = (time: () => number, over: Partial<CircuitBreakerOptions> = {}): CircuitBreakerOptions => ({
  maxFails: 3,
  windowMs: 60_000,
  failDurationMs: 30_000,
  tryDurationMs: 10_000,
  now: time,
  ...over,
});

describe("circuit breaker", () => {
  it("stays closed through fewer failures than max_fails", () => {
    const { now } = clock();
    const breaker = createCircuitBreaker(opts(now));
    breaker.record(500, 100);
    breaker.record(503, 100);
    expect(breaker.state()).toBe("closed");
    expect(breaker.ok()).toBe(true);
    expect(breaker.failures()).toBe(2);
  });

  it("opens after max_fails inside the window and refuses attempts", () => {
    const { now } = clock();
    const breaker = createCircuitBreaker(opts(now));
    breaker.record(500, 100);
    breaker.record(500, 100);
    breaker.record(500, 100);
    expect(breaker.state()).toBe("open");
    expect(breaker.ok()).toBe(false);
  });

  it("counts a transport error as a failure and a 4xx as a success", () => {
    const { now } = clock();
    const breaker = createCircuitBreaker(opts(now));
    breaker.record("error", 100);
    breaker.record(401, 100);
    expect(breaker.failures()).toBe(1);
    expect(breaker.state()).toBe("closed");
  });

  it("forgets failures older than the window", () => {
    const time = clock();
    const breaker = createCircuitBreaker(opts(time.now));
    breaker.record(500, 100);
    breaker.record(500, 100);
    time.advance(61_000);
    breaker.record(500, 100);
    expect(breaker.state()).toBe("closed");
    expect(breaker.failures()).toBe(1);
  });

  it("lets one probe through after fail_duration and closes on its success", () => {
    const time = clock();
    const breaker = createCircuitBreaker(opts(time.now));
    breaker.record(500, 100);
    breaker.record(500, 100);
    breaker.record(500, 100);
    expect(breaker.ok()).toBe(false);
    time.advance(29_000);
    expect(breaker.ok()).toBe(false);
    time.advance(1_000);
    expect(breaker.state()).toBe("half-open");
    expect(breaker.ok()).toBe(true);
    breaker.succeed(200);
    expect(breaker.state()).toBe("closed");
    expect(breaker.ok()).toBe(true);
  });

  it("re-opens when the probe fails", () => {
    const time = clock();
    const breaker = createCircuitBreaker(opts(time.now));
    breaker.record(500, 100);
    breaker.record(500, 100);
    breaker.record(500, 100);
    time.advance(30_000);
    expect(breaker.ok()).toBe(true);
    breaker.record(500, 100);
    expect(breaker.state()).toBe("open");
    expect(breaker.ok()).toBe(false);
  });

  it("bounds retries by lb_try_duration", () => {
    const time = clock();
    const breaker = createCircuitBreaker(opts(time.now));
    const startedAt = time.now();
    expect(breaker.tryExpired(startedAt)).toBe(false);
    time.advance(10_000);
    expect(breaker.tryExpired(startedAt)).toBe(false);
    time.advance(1);
    expect(breaker.tryExpired(startedAt)).toBe(true);
  });

  it("defaults to 5 failures in 60s, 30s out, 120s of retries", () => {
    const time = clock();
    const breaker = defaultCircuitBreaker(time.now);
    for (let i = 0; i < 4; i++) breaker.record(500, 100);
    expect(breaker.state()).toBe("closed");
    breaker.record(500, 100);
    expect(breaker.state()).toBe("open");
    time.advance(30_000);
    expect(breaker.ok()).toBe(true);
    expect(breaker.tryExpired(0)).toBe(false);
    time.advance(120_001);
    expect(breaker.tryExpired(0)).toBe(true);
  });

  it("CircuitOpenError names the breaker", () => {
    expect(new CircuitOpenError().name).toBe("CircuitOpenError");
    expect(new CircuitOpenError().message).toContain("temporarily unavailable");
  });

  it("guardedCall records a 5xx and refuses once the breaker opens", async () => {
    const breaker = defaultCircuitBreaker();
    const fail = () => Promise.resolve(new Response("boom", { status: 500 }));
    for (let i = 0; i < 5; i++) await expect(guardedCall(breaker, fail)).resolves.toBeInstanceOf(Response);
    let calls = 0;
    await expect(guardedCall(breaker, () => { calls++; return fail(); })).rejects.toBeInstanceOf(CircuitOpenError);
    expect(calls).toBe(0);
  });

  it("guardedCall records a transport throw and a success", async () => {
    const breaker = defaultCircuitBreaker();
    await expect(guardedCall(breaker, () => Promise.reject(new Error("reset")))).rejects.toThrow("reset");
    expect(breaker.failures()).toBe(1);
    await expect(guardedCall(breaker, () => Promise.resolve(new Response("ok", { status: 200 })))).resolves.toBeInstanceOf(Response);
    expect(breaker.state()).toBe("closed");
  });
});
