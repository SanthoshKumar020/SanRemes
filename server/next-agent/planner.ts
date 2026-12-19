// Next-level agent planner: Plan-and-Execute DAG with checkpoints.
// Pure/deterministic core — an LLM may propose steps, this module validates,
// orders, budgets and checkpoints them. No model is trusted to self-approve.
export type StepStatus = "pending" | "running" | "done" | "failed" | "blocked" | "skipped";
export interface PlanStep {
  id: string;
  title: string;
  tool: string;
  dependsOn: string[];
  verify: string; // external check that proves the step worked (never "looks done")
  status: StepStatus;
  attempts: number;
  maxAttempts: number;
  result?: string;
  error?: string;
}
export interface Plan {
  id: string;
  goal: string;
  steps: PlanStep[];
  budget: { maxSteps: number; maxMinutes: number };
  createdAt: string;
  checkpointVersion: number;
}
export function createPlan(goal: string, raw: Array<Partial<PlanStep> & { id: string; title: string; tool: string }>, budget = { maxSteps: 25, maxMinutes: 60 }): Plan {
  if (!goal.trim()) throw new Error("goal required");
  if (raw.length > budget.maxSteps) throw new Error(`plan exceeds step budget ${budget.maxSteps}`);
  const ids = new Set<string>();
  const steps: PlanStep[] = raw.map((s) => {
    if (ids.has(s.id)) throw new Error(`duplicate step id ${s.id}`);
    ids.add(s.id);
    return { dependsOn: [], verify: "output exists and is non-empty", status: "pending", attempts: 0, maxAttempts: 3, ...s } as PlanStep;
  });
  for (const s of steps) for (const d of s.dependsOn) if (!ids.has(d)) throw new Error(`step ${s.id} depends on unknown ${d}`);
  topoSort(steps); // throws on cycle
  return { id: `plan-${Date.now().toString(36)}`, goal: goal.trim(), steps, budget, createdAt: new Date().toISOString(), checkpointVersion: 1 };
}
export function topoSort(steps: PlanStep[]): PlanStep[] {
  const out: PlanStep[] = []; const state = new Map<string, number>();
  const byId = new Map(steps.map((s) => [s.id, s]));
  const visit = (s: PlanStep) => {
    const st = state.get(s.id) ?? 0;
    if (st === 1) throw new Error(`plan cycle at ${s.id}`);
    if (st === 2) return;
    state.set(s.id, 1);
    for (const d of s.dependsOn) visit(byId.get(d)!);
    state.set(s.id, 2); out.push(s);
  };
  steps.forEach(visit); return out;
}
/** Steps whose dependencies are done and that are not finished. */
export function readySteps(plan: Plan): PlanStep[] {
  const done = new Set(plan.steps.filter((s) => s.status === "done" || s.status === "skipped").map((s) => s.id));
  return topoSort(plan.steps).filter((s) => s.status === "pending" && s.dependsOn.every((d) => done.has(d)));
}
export function markStep(plan: Plan, id: string, status: StepStatus, note?: string): Plan {
  const s = plan.steps.find((x) => x.id === id);
  if (!s) throw new Error(`unknown step ${id}`);
  if (status === "running") s.attempts += 1;
  s.status = status;
  if (status === "done") s.result = note;
  if (status === "failed") {
    s.error = note;
    // Bounded retry: back to pending until maxAttempts, then blocked for human/replan.
    s.status = s.attempts < s.maxAttempts ? "pending" : "blocked";
  }
  plan.checkpointVersion += 1;
  return plan;
}
export function serializeCheckpoint(plan: Plan): string { return JSON.stringify(plan); }
export function resumeCheckpoint(json: string): Plan {
  const plan = JSON.parse(json) as Plan;
  if (!plan.goal || !Array.isArray(plan.steps)) throw new Error("invalid checkpoint");
  // A crash mid-step must not leave a step "running" forever: requeue it.
  for (const s of plan.steps) if (s.status === "running") s.status = "pending";
  topoSort(plan.steps);
  return plan;
}
export function planProgress(plan: Plan): { done: number; total: number; blocked: string[]; complete: boolean } {
  const done = plan.steps.filter((s) => s.status === "done" || s.status === "skipped").length;
  return { done, total: plan.steps.length, blocked: plan.steps.filter((s) => s.status === "blocked").map((s) => s.id), complete: done === plan.steps.length };
}
/** Default video-edit plan (research worked example), API/code first, GUI last. */
export function videoEditPlan(goal: string): Plan {
  return createPlan(goal, [
    { id: "intake", title: "Probe media, snapshot originals", tool: "ffprobe", verify: "duration/resolution/audio streams known" },
    { id: "analyse", title: "Transcript, silences, scenes", tool: "whisper+ffmpeg", dependsOn: ["intake"], verify: "word timestamps + silence list exist" },
    { id: "gaps", title: "Check tools/assets, propose installs", tool: "tool-acquisition", dependsOn: ["analyse"], verify: "every capability present or approved proposal" },
    { id: "learn", title: "Learn unknown technique from tutorials", tool: "learn-youtube", dependsOn: ["analyse"], verify: "skill draft tested on 10s sample" },
    { id: "timeline", title: "Build timeline JSON", tool: "video-pipeline", dependsOn: ["gaps", "learn"], verify: "timeline validates, no overlaps/gaps unintended" },
    { id: "render", title: "Render draft with FFmpeg", tool: "ffmpeg", dependsOn: ["timeline"], verify: "output probes OK, non-empty" },
    { id: "qa", title: "QA frames/audio/captions, iterate", tool: "verifier", dependsOn: ["render"], verify: "loudness/black-frame/caption checks pass" },
    { id: "deliver", title: "Human review, final render + report", tool: "human-gate", dependsOn: ["qa"], verify: "user approved final" },
  ]);
}
