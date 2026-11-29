import assert from "node:assert/strict";
import test from "node:test";
import {
  PlanDocStore,
  advancePlan,
  createPlanDoc,
  markStepDone,
  nextPendingStep,
  parsePlanSteps,
  planDocToText,
  planProgress,
  setActiveStep,
  type PlanDoc,
} from "./planDocs";
import type { SessionStoreShape } from "./sessions";

function memoryStore(): SessionStoreShape & { values: Map<string, unknown> } {
  const values = new Map<string, unknown>();
  return {
    values,
    get: (key: string) => values.get(key),
    update: async (key: string, value: unknown) => {
      values.set(key, value);
    },
  };
}

test("parsePlanSteps reads numbered and checkbox steps with their files", () => {
  const steps = parsePlanSteps([
    "1. Add the meter in `src/tokenMeter.ts`.",
    "2. Wire it into src/webview.ts and extension.ts.",
    "- [ ] Write tests for the meter.",
    "Not a step, just prose.",
  ].join("\n"));
  assert.equal(steps.length, 3);
  assert.equal(steps[0].title, "Add the meter in `src/tokenMeter.ts`.");
  assert.deepEqual(steps[0].files, ["src/tokenMeter.ts"]);
  assert.deepEqual(steps[1].files, ["src/webview.ts"]);
  assert.deepEqual(steps[2].files, []);
});

test("plan progress, active step and advancing track Implement this plan", () => {
  const doc = createPlanDoc("t1", "Add the meter", [
    { title: "Build the meter", files: ["src/tokenMeter.ts"] },
    { title: "Wire the panel", files: [] },
  ]);
  assert.deepEqual(planProgress(doc), { done: 0, total: 2, percent: 0 });
  assert.equal(nextPendingStep(doc)?.title, "Build the meter");
  const started = setActiveStep(doc, "step-1");
  assert.equal(started.activeStepId, "step-1");
  const advanced = advancePlan(started);
  assert.equal(advanced.steps[0].done, true);
  assert.equal(advanced.activeStepId, "step-2");
  assert.deepEqual(planProgress(advanced), { done: 1, total: 2, percent: 50 });
  const finished = advancePlan(advanced);
  assert.equal(finished.steps[1].done, true);
  assert.equal(finished.activeStepId, undefined);
  assert.deepEqual(planProgress(finished), { done: 2, total: 2, percent: 100 });
});

test("markStepDone marks one step and moves the active pointer on", () => {
  const doc = createPlanDoc("t1", "Plan", [{ title: "A", files: [] }, { title: "B", files: [] }]);
  const done = markStepDone(setActiveStep(doc, "step-1"), "step-1");
  assert.equal(done.steps[0].done, true);
  assert.equal(done.activeStepId, "step-2");
});

test("planDocToText renders checkboxes, the active step and progress", () => {
  const doc: PlanDoc = {
    threadId: "t1",
    title: "Add the meter",
    steps: [
      { id: "step-1", title: "Build it", files: ["src/tokenMeter.ts"], done: true },
      { id: "step-2", title: "Wire it", files: [], done: false },
    ],
    activeStepId: "step-2",
    updatedAt: 1,
  };
  const text = planDocToText(doc);
  assert.match(text, /- \[x\] Build it — src\/tokenMeter\.ts/);
  assert.match(text, /- \[ \] Wire it \(in progress\)/);
  assert.match(text, /1\/2 steps done \(50%\)\./);
});

test("PlanDocStore saves, gets and removes plans per thread", async () => {
  const backing = memoryStore();
  const store = new PlanDocStore(backing);
  const doc = createPlanDoc("t1", "Plan", [{ title: "A", files: [] }]);
  await store.save(doc);
  assert.equal(store.get("t1")?.title, "Plan");
  assert.equal(store.get("t2"), undefined);
  await store.remove("t1");
  assert.equal(store.get("t1"), undefined);
});
