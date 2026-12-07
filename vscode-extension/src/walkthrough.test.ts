import assert from "node:assert/strict";
import test from "node:test";
import { WALKTHROUGH_ID, WALKTHROUGH_STEPS } from "./walkthrough";

test("walkthrough covers install, Copilot, free Groq, first chat, plan, checkpoints and Hub", () => {
  assert.equal(WALKTHROUGH_ID, "sanremes.getStarted");
  assert.deepEqual(
    WALKTHROUGH_STEPS.map((step) => step.id),
    ["open-panel", "copilot-sign-in", "free-groq", "first-chat", "plan-mode", "checkpoints", "hub"],
  );
  for (const step of WALKTHROUGH_STEPS) {
    assert.ok(step.title.length > 0, step.id);
    assert.ok(step.description.length > 0, step.id);
  }
  const copilot = WALKTHROUGH_STEPS.find((step) => step.id === "copilot-sign-in");
  assert.match(copilot?.description ?? "", /sign in with GitHub/i);
  const groq = WALKTHROUGH_STEPS.find((step) => step.id === "free-groq");
  assert.match(groq?.description ?? "", /console\.groq\.com\/keys/);
  assert.match(groq?.description ?? "", /SecretStorage/);
  const plan = WALKTHROUGH_STEPS.find((step) => step.id === "plan-mode");
  assert.match(plan?.description ?? "", /Implement this plan/);
  const checkpoints = WALKTHROUGH_STEPS.find((step) => step.id === "checkpoints");
  assert.match(checkpoints?.description ?? "", /Rewind/);
  const hub = WALKTHROUGH_STEPS.find((step) => step.id === "hub");
  assert.ok(hub?.completionEvents.includes("onCommand:sanremes.openHub"));
});
