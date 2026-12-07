import assert from "node:assert/strict";
import test from "node:test";
import {
  createFeedbackState,
  feedbackErrorKey,
  feedbackStopNote,
  MAX_FEEDBACK_DIAGNOSTICS,
  MAX_FEEDBACK_ROUNDS,
  planFeedbackRound,
} from "./feedbackLoop";
import type { DiagnosticsEntry as ContextDiagnosticsEntry } from "./context";

const entry = (file: string, message: string, line = 12): ContextDiagnosticsEntry => ({
  file,
  line,
  column: 3,
  severity: "error",
  message,
});

test("feedback loop: builds a follow-up from the changed files' diagnostics and the terminal tail", () => {
  const plan = planFeedbackRound(createFeedbackState(), {
    changedFiles: ["src/app.ts"],
    diagnostics: [entry("src/app.ts", "Cannot find name 'foo'"), entry("src/other.ts", "Not changed by this turn")],
    terminalOutput: "npm test failed\n1 failing",
  });
  assert.ok(plan.followUp !== null);
  assert.match(plan.followUp, /src\/app\.ts:12:3 error: Cannot find name 'foo'/);
  assert.match(plan.followUp, /npm test failed/);
  assert.doesNotMatch(plan.followUp, /other\.ts/);
  assert.equal(plan.state.round, 1);
});

test("feedback loop: dedups the same error and caps how many are fed back", () => {
  const diagnostics: ContextDiagnosticsEntry[] = [];
  for (let i = 0; i < MAX_FEEDBACK_DIAGNOSTICS + 5; i++) {
    diagnostics.push(entry("src/app.ts", `Error ${i}`, i + 1));
  }
  diagnostics.push(entry("src/app.ts", "Error 0", 1));
  const plan = planFeedbackRound(createFeedbackState(), { changedFiles: ["src/app.ts"], diagnostics, terminalOutput: "" });
  assert.ok(plan.followUp !== null);
  const fed = plan.followUp.match(/- src\/app\.ts:/g) ?? [];
  assert.equal(fed.length, MAX_FEEDBACK_DIAGNOSTICS);
  assert.equal(new Set(plan.followUp.match(/Error \d+/g)).size, MAX_FEEDBACK_DIAGNOSTICS);
  assert.doesNotMatch(plan.followUp, /Error 10/);
});

test("feedback loop: never feeds back the same error twice in a row", () => {
  const input = { changedFiles: ["src/app.ts"], diagnostics: [entry("src/app.ts", "Cannot find name 'foo'")], terminalOutput: "" };
  const first = planFeedbackRound(createFeedbackState(), input);
  assert.ok(first.followUp !== null);
  const second = planFeedbackRound(first.state, input);
  assert.equal(second.followUp, null);
  assert.equal(second.stopped, "unchanged");
  assert.match(feedbackStopNote("unchanged"), /same errors came back unchanged/);
});

test("feedback loop: a new error in the next round is fed back, the old one is not", () => {
  const first = planFeedbackRound(createFeedbackState(), {
    changedFiles: ["src/app.ts"],
    diagnostics: [entry("src/app.ts", "Cannot find name 'foo'")],
    terminalOutput: "",
  });
  const second = planFeedbackRound(first.state, {
    changedFiles: ["src/app.ts"],
    diagnostics: [entry("src/app.ts", "Cannot find name 'foo'"), entry("src/app.ts", "Missing semicolon", 20)],
    terminalOutput: "",
  });
  assert.ok(second.followUp !== null);
  assert.match(second.followUp, /Missing semicolon/);
  assert.doesNotMatch(second.followUp, /Cannot find name 'foo'/);
  assert.equal(second.state.round, 2);
});

test("feedback loop: stops after two automatic rounds and tells the person", () => {
  let state = createFeedbackState();
  for (let round = 0; round < MAX_FEEDBACK_ROUNDS; round++) {
    const plan = planFeedbackRound(state, {
      changedFiles: ["src/app.ts"],
      diagnostics: [entry("src/app.ts", `Error ${round}`, round + 1)],
      terminalOutput: "",
    });
    assert.ok(plan.followUp !== null);
    state = plan.state;
  }
  const stopped = planFeedbackRound(state, {
    changedFiles: ["src/app.ts"],
    diagnostics: [entry("src/app.ts", "Error 2", 3)],
    terminalOutput: "",
  });
  assert.equal(stopped.followUp, null);
  assert.equal(stopped.stopped, "rounds-exhausted");
  assert.match(feedbackStopNote("rounds-exhausted"), /2 automatic fix rounds/);
});

test("feedback loop: no errors means no follow-up", () => {
  const plan = planFeedbackRound(createFeedbackState(), { changedFiles: ["src/app.ts"], diagnostics: [], terminalOutput: "" });
  assert.equal(plan.followUp, null);
  assert.equal(plan.stopped, "no-errors");
});

test("feedback loop: terminal-only output is fed back once, then there is nothing new", () => {
  const input = { changedFiles: ["src/app.ts"], diagnostics: [], terminalOutput: "Error: exit code 1" };
  const first = planFeedbackRound(createFeedbackState(), input);
  assert.ok(first.followUp !== null);
  assert.match(first.followUp, /exit code 1/);
  const second = planFeedbackRound(first.state, input);
  assert.equal(second.followUp, null);
  assert.equal(second.stopped, "no-errors");
});

test("feedback loop: error keys are stable for the same diagnostic", () => {
  assert.equal(feedbackErrorKey(entry("src/app.ts", "Boom")), "src/app.ts:12:3:Boom");
});
