import { describe, expect, it } from "vitest";

import { createPlan, nextReadySteps, planStatus, recordStep, revisePlan } from "./planner.ts";

describe("createPlan", () => {
  it("rejects a duplicate step id", () => {
    expect(() =>
      createPlan("goal", [
        { id: "a", title: "A" },
        { id: "a", title: "A again" },
      ]),
    ).toThrow('plan step id "a" is used twice');
  });

  it("rejects a dependency on an unknown step", () => {
    expect(() => createPlan("goal", [{ id: "a", title: "A", dependsOn: ["nope"] }])).toThrow(
      'depends on unknown step "nope"',
    );
  });

  it("rejects a dependency cycle", () => {
    expect(() =>
      createPlan("goal", [
        { id: "a", title: "A", dependsOn: ["b"] },
        { id: "b", title: "B", dependsOn: ["a"] },
      ]),
    ).toThrow("dependency cycle");
  });
});

describe("nextReadySteps", () => {
  it("only returns steps whose dependencies are done", () => {
    const plan = createPlan("goal", [
      { id: "a", title: "A" },
      { id: "b", title: "B", dependsOn: ["a"] },
      { id: "c", title: "C" },
    ]);
    expect(nextReadySteps(plan).map((step) => step.id)).toEqual(["a", "c"]);
    const done = recordStep(plan, "a", { ok: true });
    expect(nextReadySteps(done).map((step) => step.id)).toEqual(["b", "c"]);
  });

  it("does not mutate the input plan", () => {
    const plan = createPlan("goal", [{ id: "a", title: "A" }]);
    const done = recordStep(plan, "a", { ok: true });
    expect(plan.steps[0]?.status).toBe("pending");
    expect(done.steps[0]?.status).toBe("done");
  });
});

describe("revisePlan", () => {
  it("replaces a failed step and rewires its dependents", () => {
    const plan = createPlan("goal", [
      { id: "a", title: "A" },
      { id: "b", title: "B", dependsOn: ["a"] },
      { id: "c", title: "C", dependsOn: ["b"] },
    ]);
    const failed = recordStep(recordStep(plan, "a", { ok: true }), "b", { ok: false, note: "broke" });
    const revised = revisePlan(failed, "b", [
      { id: "b1", title: "B retry 1" },
      { id: "b2", title: "B retry 2" },
    ]);
    const byId = new Map(revised.steps.map((step) => [step.id, step]));
    expect(byId.get("b1")?.dependsOn).toEqual(["a"]);
    expect(byId.get("b2")?.dependsOn).toEqual(["b1"]);
    expect(byId.get("c")?.dependsOn).toEqual(["b2"]);
    expect(nextReadySteps(revised).map((step) => step.id)).toEqual(["b1"]);
  });

  it("blocks the failed step and its dependents when nothing replaces it", () => {
    const plan = createPlan("goal", [
      { id: "a", title: "A" },
      { id: "b", title: "B", dependsOn: ["a"] },
      { id: "c", title: "C", dependsOn: ["b"] },
    ]);
    const failed = recordStep(plan, "a", { ok: false });
    const revised = revisePlan(failed, "a", []);
    expect(planStatus(revised)).toBe("blocked");
    expect(revised.steps.map((step) => step.status)).toEqual(["blocked", "blocked", "blocked"]);
  });
});

describe("planStatus", () => {
  it("is complete when every step is done", () => {
    const plan = createPlan("goal", [{ id: "a", title: "A" }]);
    expect(planStatus(recordStep(plan, "a", { ok: true }))).toBe("complete");
  });
});
