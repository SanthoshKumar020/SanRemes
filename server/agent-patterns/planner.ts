export type PlanStepStatus = "pending" | "done" | "failed" | "blocked";

export interface PlanStepInput {
  id: string;
  title: string;
  dependsOn?: readonly string[];
}

export interface PlanStep {
  id: string;
  title: string;
  dependsOn: readonly string[];
  status: PlanStepStatus;
  note?: string;
}

export interface Plan {
  goal: string;
  steps: PlanStep[];
}

/** Builds a plan, rejecting duplicate ids, unknown dependencies and dependency cycles. */
export function createPlan(goal: string, steps: readonly PlanStepInput[]): Plan {
  const ids = new Set<string>();
  for (const step of steps) {
    if (ids.has(step.id)) throw new Error(`plan step id "${step.id}" is used twice`);
    ids.add(step.id);
  }
  for (const step of steps) {
    for (const dep of step.dependsOn ?? []) {
      if (!ids.has(dep)) throw new Error(`plan step "${step.id}" depends on unknown step "${dep}"`);
    }
  }
  const plan: Plan = {
    goal,
    steps: steps.map((step) => ({ id: step.id, title: step.title, dependsOn: [...(step.dependsOn ?? [])], status: "pending" as PlanStepStatus })),
  };
  if (topologicalOrder(plan) === null) throw new Error("plan steps contain a dependency cycle");
  return plan;
}

/** Steps whose dependencies are all done and that have not run yet, in plan order. */
export function nextReadySteps(plan: Plan): PlanStep[] {
  const done = new Set(plan.steps.filter((step) => step.status === "done").map((step) => step.id));
  return plan.steps.filter((step) => step.status === "pending" && step.dependsOn.every((dep) => done.has(dep)));
}

/** Records one step's outcome and returns the updated plan. The input plan is not mutated. */
export function recordStep(
  plan: Plan,
  stepId: string,
  result: { ok: boolean; note?: string },
): Plan {
  return {
    ...plan,
    steps: plan.steps.map((step) =>
      step.id === stepId
        ? { ...step, status: result.ok ? "done" : "failed", ...(result.note !== undefined ? { note: result.note } : {}) }
        : step,
    ),
  };
}

/**
 * Replaces a failed step with new steps. The replacements inherit the failed step's dependencies, and
 * steps that depended on the failed step now depend on the last replacement instead. An empty replacement
 * blocks the failed step and everything waiting on it.
 */
export function revisePlan(plan: Plan, failedStepId: string, replacement: readonly PlanStepInput[]): Plan {
  const failed = plan.steps.find((step) => step.id === failedStepId);
  if (!failed) throw new Error(`plan has no step "${failedStepId}"`);
  if (failed.status !== "failed") throw new Error(`plan step "${failedStepId}" has not failed`);
  for (const step of replacement) {
    if (plan.steps.some((existing) => existing.id === step.id)) throw new Error(`plan step id "${step.id}" is already used`);
  }
  if (replacement.length === 0) {
    const blocked = new Set<string>([failedStepId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const step of plan.steps) {
        if (!blocked.has(step.id) && step.status === "pending" && step.dependsOn.some((dep) => blocked.has(dep))) {
          blocked.add(step.id);
          changed = true;
        }
      }
    }
    return {
      ...plan,
      steps: plan.steps.map((step) => (blocked.has(step.id) ? { ...step, status: "blocked" as PlanStepStatus } : step)),
    };
  }
  const lastReplacementId = replacement[replacement.length - 1]!.id;
  const newSteps: PlanStep[] = [];
  for (const step of plan.steps) {
    if (step.id === failedStepId) {
      for (const [index, item] of replacement.entries()) {
        newSteps.push({
          id: item.id,
          title: item.title,
          dependsOn: index === 0 ? [...failed.dependsOn] : [replacement[index - 1]!.id],
          status: "pending",
        });
      }
      continue;
    }
    newSteps.push({
      ...step,
      dependsOn: step.dependsOn.map((dep) => (dep === failedStepId ? lastReplacementId : dep)),
    });
  }
  return { ...plan, steps: newSteps };
}

export type PlanStatus = "in-progress" | "complete" | "blocked";

/** Complete when every step is done; blocked when a step is blocked and nothing is ready to run. */
export function planStatus(plan: Plan): PlanStatus {
  if (plan.steps.every((step) => step.status === "done")) return "complete";
  if (plan.steps.some((step) => step.status === "blocked") && nextReadySteps(plan).length === 0) return "blocked";
  return "in-progress";
}

function topologicalOrder(plan: Plan): string[] | null {
  const inDegree = new Map<string, number>();
  const outgoing = new Map<string, string[]>();
  for (const step of plan.steps) {
    inDegree.set(step.id, step.dependsOn.length);
    for (const dep of step.dependsOn) {
      const list = outgoing.get(dep) ?? [];
      list.push(step.id);
      outgoing.set(dep, list);
    }
  }
  const queue = plan.steps.filter((step) => inDegree.get(step.id) === 0).map((step) => step.id);
  const order: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    order.push(id);
    for (const next of outgoing.get(id) ?? []) {
      const remaining = inDegree.get(next)! - 1;
      inDegree.set(next, remaining);
      if (remaining === 0) queue.push(next);
    }
  }
  return order.length === plan.steps.length ? order : null;
}
