import assert from "node:assert/strict";
import test from "node:test";
import { parseRetryAfter, statusStripModel } from "./statusStrip";

test("parseRetryAfter reads seconds and rejects junk", () => {
  assert.equal(parseRetryAfter("30"), 30);
  assert.equal(parseRetryAfter("  5 "), 5);
  assert.equal(parseRetryAfter(null), null);
  assert.equal(parseRetryAfter("soon"), null);
  assert.equal(parseRetryAfter("0"), null);
});

test("status strip shows model, mode and connection at a glance", () => {
  const model = statusStripModel({
    chatMode: "direct",
    providerLabel: "Groq",
    model: "openai/gpt-oss-120b",
    workMode: "plan",
    permissionModeLabel: "Ask",
    connection: "ok",
    now: 1000,
  });
  assert.equal(model.connectionLabel, "Connected");
  assert.equal(model.modelLabel, "Groq · openai/gpt-oss-120b");
  assert.match(model.modeLabel, /Direct · plan · Ask/);
  assert.equal(model.rateLimit, undefined);
  assert.match(model.text, /Connected · Groq/);
});

test("Bot API mode shows Bot API, not a provider", () => {
  const model = statusStripModel({ chatMode: "bot", connection: "ok", now: 1000 });
  assert.equal(model.modelLabel, "Bot API");
  assert.equal(model.modeLabel, "Bot API");
});

test("a recent 429 shows the retry wait, an expired one does not", () => {
  const limited = statusStripModel({ chatMode: "direct", providerLabel: "Groq", connection: "error", lastRateLimitAt: 1000, retryAfterSeconds: 60, now: 31000 });
  assert.equal(limited.rateLimit?.secondsLeft, 30);
  assert.equal(limited.rateLimit?.limitedUntil, 61000);
  assert.match(limited.text, /Rate limited — retry in 30s/);
  const expired = statusStripModel({ chatMode: "direct", providerLabel: "Groq", connection: "ok", lastRateLimitAt: 1000, retryAfterSeconds: 60, now: 61000 });
  assert.equal(expired.rateLimit, undefined);
  assert.doesNotMatch(expired.text, /Rate limited/);
});

test("no Retry-After falls back to a 60s wait", () => {
  const model = statusStripModel({ chatMode: "bot", connection: "error", lastRateLimitAt: 0, retryAfterSeconds: null, now: 10000 });
  assert.equal(model.rateLimit?.retryAfterSeconds, 60);
  assert.equal(model.rateLimit?.secondsLeft, 50);
});
