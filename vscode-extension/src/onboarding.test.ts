import assert from "node:assert/strict";
import test from "node:test";
import {
  copilotSessionTag,
  isCopilotSession,
  needsOnboarding,
  onboardingCards,
  vscodeAtLeast,
} from "./onboarding";

test("vscodeAtLeast compares dotted versions", () => {
  assert.equal(vscodeAtLeast("1.90.0", "1.90.0"), true);
  assert.equal(vscodeAtLeast("1.91.2", "1.90.0"), true);
  assert.equal(vscodeAtLeast("1.89.9", "1.90.0"), false);
  assert.equal(vscodeAtLeast(null, "1.90.0"), false);
  assert.equal(vscodeAtLeast("1.90", "1.90.0"), true);
});

test("onboarding shows Copilot first and primary, with the other two paths", () => {
  const cards = onboardingCards({ vscodeVersion: "1.95.0", copilotModelsAvailable: true, groqKeySet: true, botConfigured: true });
  assert.deepEqual(cards.map((card) => card.id), ["copilot", "groq", "bot"]);
  assert.equal(cards[0].primary, true);
  assert.equal(cards[1].primary, false);
  assert.equal(cards[2].primary, false);
  assert.ok(cards.every((card) => card.state === "ready"));
  assert.equal(needsOnboarding(cards), false);
});

test("Copilot card is unavailable below VS Code 1.90, with a plain reason", () => {
  const cards = onboardingCards({ vscodeVersion: "1.85.0", copilotModelsAvailable: false, groqKeySet: false, botConfigured: false });
  assert.equal(cards[0].state, "unavailable");
  assert.match(cards[0].reason ?? "", /VS Code 1\.90 or newer/);
  assert.equal(cards[0].command, "sanremes.setupDirect");
  assert.equal(cards[0].arg, "copilot");
  assert.equal(needsOnboarding(cards), true);
});

test("Copilot card needs setup when no model is available, Groq when no key is saved", () => {
  const cards = onboardingCards({ vscodeVersion: "1.95.0", copilotModelsAvailable: false, groqKeySet: false, botConfigured: false });
  assert.equal(cards[0].state, "needs_setup");
  assert.match(cards[0].reason ?? "", /Install the GitHub Copilot Chat extension/);
  assert.equal(cards[1].state, "needs_setup");
  assert.match(cards[1].reason ?? "", /console\.groq\.com\/keys/);
  assert.equal(cards[1].arg, "groq");
  assert.equal(cards[2].state, "needs_setup");
  assert.match(cards[2].reason ?? "", /Bot API card/);
});

test("Copilot chats are tagged direct:copilot so they never mix with other modes", () => {
  assert.equal(copilotSessionTag("chat"), "direct:copilot:chat");
  assert.equal(copilotSessionTag("build"), "direct:copilot:build");
  assert.equal(isCopilotSession("direct:copilot:plan"), true);
  assert.equal(isCopilotSession("direct:groq:chat"), false);
  assert.equal(isCopilotSession(undefined), false);
});
