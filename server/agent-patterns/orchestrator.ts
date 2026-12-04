import { fanOut } from "./parallel.ts";
import { createPlan, nextReadySteps, planStatus, recordStep, revisePlan, type Plan, type PlanStepInput } from "./planner.ts";

/** One step handed to one worker: which plan step, and which worker runs it. */
export interface WorkerAssignment {
  stepId: string;
  title: string;
  workerId: string;
}

export interface WorkerResult {
  stepId: string;
  ok: boolean;
  output: string;
  note?: string;
}

export interface OrchestrateArgs {
  goal: string;
  steps: readonly PlanStepInput[];
  /** Which worker runs a step. */
  assign: (step: { id: string; title: string }) => string;
  /** Runs one assignment, usually through the existing delegation path. */
  dispatch: (assignment: WorkerAssignment) => Promise<WorkerResult>;
  /** Merges the workers' outputs into one result. */
  assemble: (results: readonly WorkerResult[]) => string;
  /** Optional quality gate on the assembled result. */
  check?: (assembled: string) => { ok: boolean; note?: string } | Promise<{ ok: boolean; note?: string }>;
  /** Replacement steps for a failed one, or null when it cannot be revised. */
  revise?: (failed: WorkerResult) => PlanStepInput[] | null;
  /** How many dispatch rounds run. Defaults to 3. */
  maxRounds?: number;
}

export interface OrchestrateResult {
  assembled: string;
  results: WorkerResult[];
  status: "complete" | "blocked" | "check-failed";
  rounds: number;
}

/** Drives a plan: dispatches each ready step to its worker in parallel, records outcomes, revises failed
 * steps, then assembles the outputs and runs the quality gate when one is given. */
export async function orchestrate(args: OrchestrateArgs): Promise<OrchestrateResult> {
  const maxRounds = args.maxRounds ?? 3;
  if (maxRounds < 1) throw new Error("maxRounds must be 1 or more");
  let plan: Plan = createPlan(args.goal, args.steps);
  const results: WorkerResult[] = [];
  let rounds = 0;

  const finish = async (status: "complete" | "blocked" | "check-failed"): Promise<OrchestrateResult> => {
    const assembled = args.assemble(results);
    if (status === "complete" && args.check) {
      const check = await args.check(assembled);
      if (!check.ok) return { assembled, results, status: "check-failed", rounds };
    }
    return { assembled, results, status, rounds };
  };

  for (;;) {
    const status = planStatus(plan);
    if (status === "complete") return finish("complete");
    if (status === "blocked") return finish("blocked");
    const ready = nextReadySteps(plan);
    if (ready.length === 0) return finish("blocked");
    if (rounds >= maxRounds) return finish("blocked");
    rounds += 1;
    const summary = await fanOut(
      ready.map((step) => ({
        id: step.id,
        run: () => args.dispatch({ stepId: step.id, title: step.title, workerId: args.assign(step) }),
      })),
    );
    for (const outcome of summary.results) {
      const worker: WorkerResult =
        outcome.status === "fulfilled" && outcome.value !== undefined
          ? outcome.value
          : { stepId: outcome.id, ok: false, output: "", note: outcome.error ?? "dispatch failed" };
      results.push(worker);
      plan = recordStep(plan, worker.stepId, { ok: worker.ok, ...(worker.note !== undefined ? { note: worker.note } : {}) });
      if (!worker.ok) {
        const replacement = args.revise?.(worker) ?? null;
        plan = revisePlan(plan, worker.stepId, replacement ?? []);
      }
    }
  }
}
