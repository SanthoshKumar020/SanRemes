import assert from "node:assert/strict";
import test from "node:test";
import { compactMessages, estimateTokens, measureMessages, usageMeter } from "./tokenMeter";

test("estimateTokens is chars over four, labelled an estimate by the caller", () => {
  assert.equal(estimateTokens(""), 0);
  assert.equal(estimateTokens("abcd"), 1);
  assert.equal(estimateTokens("abcde"), 2);
  assert.equal(estimateTokens("x".repeat(4000)), 1000);
});

test("measureMessages totals per-message and running usage", () => {
  const usage = measureMessages([
    { role: "system", content: "abcd" },
    { role: "user", content: "abcdefgh" },
    { role: "assistant", content: "ab" },
  ]);
  assert.deepEqual(usage.perMessage, [
    { role: "system", chars: 4, tokensEstimate: 1 },
    { role: "user", chars: 8, tokensEstimate: 2 },
    { role: "assistant", chars: 2, tokensEstimate: 1 },
  ]);
  assert.equal(usage.totalChars, 14);
  assert.equal(usage.totalTokensEstimate, 4);
  assert.equal(usage.messageCount, 3);
});

test("usageMeter labels the total as an estimate and a percent of budget", () => {
  const usage = measureMessages([{ role: "user", content: "x".repeat(4000) }]);
  const meter = usageMeter(usage, 7500);
  assert.equal(meter.totalTokensEstimate, 1000);
  assert.equal(meter.percentOfBudget, 13);
  assert.match(meter.label, /~1,000 tokens \(estimate\)/);
  assert.match(meter.label, /13% of ~7,500 budget/);
  const over = usageMeter(measureMessages([{ role: "user", content: "x".repeat(40000) }]), 7500);
  assert.equal(over.percentOfBudget, 100);
});

test("compactMessages drops the oldest turns first and keeps the system prompt and latest turns", () => {
  const messages = [
    { role: "system" as const, content: "system prompt" },
    { role: "user" as const, content: "one" },
    { role: "assistant" as const, content: "two" },
    { role: "user" as const, content: "three" },
    { role: "assistant" as const, content: "four" },
    { role: "user" as const, content: "five" },
    { role: "assistant" as const, content: "six" },
  ];
  const compacted = compactMessages(messages, { keepLastTurns: 1 });
  assert.equal(compacted.droppedCount, 4);
  assert.ok(compacted.droppedTokensEstimate > 0);
  assert.equal(compacted.messages[0].content, "system prompt");
  assert.match(compacted.messages[1].content, /Context compacted: 4 older message/);
  assert.deepEqual(compacted.messages.slice(2).map((entry) => entry.content), ["five", "six"]);
  assert.match(compacted.summary ?? "", /latest 1 turn/);
});

test("compactMessages leaves a short history alone", () => {
  const messages = [
    { role: "system" as const, content: "system" },
    { role: "user" as const, content: "hi" },
  ];
  const compacted = compactMessages(messages);
  assert.equal(compacted.droppedCount, 0);
  assert.equal(compacted.summary, null);
  assert.deepEqual(compacted.messages, messages);
});
