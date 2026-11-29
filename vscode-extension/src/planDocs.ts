/** Plan documents: the editable plan behind Plan mode's "Implement this plan"
 * button. Steps carry done/pending state and the files each step touches;
 * the store is globalState-shaped so a plan survives a reload. Plan mode
 * itself still lives in context.ts; this module only tracks the plan once
 * the bot has written one. */

import type { SessionStoreShape } from "./sessions";

export interface PlanStep {
  id: string;
  title: string;
  files: string[];
  done: boolean;
}

export interface PlanDoc {
  /** The thread the plan belongs to. */
  threadId: string;
  title: string;
  steps: PlanStep[];
  /** The step being implemented now, when one is. */
  activeStepId?: string;
  updatedAt: number;
}

export const PLAN_DOCS_KEY = "sanremes.planDocs";
export const MAX_PLAN_DOCS = 20;

export function planProgress(doc: PlanDoc): { done: number; total: number; percent: number } {
  const done = doc.steps.filter((step) => step.done).length;
  const total = doc.steps.length;
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

export function nextPendingStep(doc: PlanDoc): PlanStep | undefined {
  return doc.steps.find((step) => !step.done);
}

export function createPlanDoc(threadId: string, title: string, steps: Omit<PlanStep, "id" | "done">[]): PlanDoc {
  return {
    threadId,
    title,
    steps: steps.map((step, index) => ({ ...step, id: `step-${index + 1}`, done: false })),
    updatedAt: Date.now(),
  };
}

export function markStepDone(doc: PlanDoc, stepId: string): PlanDoc {
  return {
    ...doc,
    steps: doc.steps.map((step) => (step.id === stepId ? { ...step, done: true } : step)),
    activeStepId: doc.activeStepId === stepId ? nextPendingStep({ ...doc, steps: doc.steps.map((step) => (step.id === stepId ? { ...step, done: true } : step)) })?.id : doc.activeStepId,
    updatedAt: Date.now(),
  };
}

export function setActiveStep(doc: PlanDoc, stepId: string | undefined): PlanDoc {
  return { ...doc, activeStepId: stepId, updatedAt: Date.now() };
}

/** "Implement this plan" tracking: mark the active step done and move to the
 * next pending one; when none is left the plan is finished. */
export function advancePlan(doc: PlanDoc): PlanDoc {
  const active = doc.activeStepId ?? nextPendingStep(doc)?.id;
  if (!active) return doc;
  const done = markStepDone(doc, active);
  const next = nextPendingStep(done);
  return { ...done, activeStepId: next?.id };
}

/** Parse a plan reply into steps: numbered or checkbox lines are steps, and
 * any workspace-relative path named in the line is that step's file list. */
export function parsePlanSteps(reply: string): Omit<PlanStep, "id" | "done">[] {
  const steps: Omit<PlanStep, "id" | "done">[] = [];
  for (const line of reply.split("\n")) {
    const match = line.match(/^\s*(?:\d+[.)]|[-*]\s+\[[ xX]\])\s+(.+)$/);
    if (!match) continue;
    const title = match[1].trim();
    if (!title) continue;
    const files = [...new Set([...title.matchAll(/`?((?:src|lib|test|tests|app|server|shared)\/[A-Za-z0-9_./-]+)`?/g)].map((found) => found[1].replace(/`$/, "")))];
    steps.push({ title, files });
  }
  return steps;
}

export function planDocToText(doc: PlanDoc): string {
  const lines = [`Plan: ${doc.title}`];
  for (const step of doc.steps) {
    const mark = step.done ? "[x]" : "[ ]";
    const active = step.id === doc.activeStepId ? " (in progress)" : "";
    const files = step.files.length > 0 ? ` — ${step.files.join(", ")}` : "";
    lines.push(`- ${mark} ${step.title}${active}${files}`);
  }
  const progress = planProgress(doc);
  lines.push(`${progress.done}/${progress.total} steps done (${progress.percent}%).`);
  return lines.join("\n");
}

export class PlanDocStore {
  constructor(private readonly store: SessionStoreShape) {}

  list(): PlanDoc[] {
    const raw = this.store.get(PLAN_DOCS_KEY);
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is PlanDoc =>
        typeof item === "object" && item !== null && typeof (item as PlanDoc).threadId === "string" && Array.isArray((item as PlanDoc).steps),
    );
  }

  get(threadId: string): PlanDoc | undefined {
    return this.list().find((doc) => doc.threadId === threadId);
  }

  async save(doc: PlanDoc): Promise<void> {
    const rest = this.list().filter((item) => item.threadId !== doc.threadId);
    await this.store.update(PLAN_DOCS_KEY, [doc, ...rest].slice(0, MAX_PLAN_DOCS));
  }

  async remove(threadId: string): Promise<void> {
    await this.store.update(
      PLAN_DOCS_KEY,
      this.list().filter((doc) => doc.threadId !== threadId),
    );
  }
}
