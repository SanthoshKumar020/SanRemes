import type { Message } from "@/state/store";
import { isToolStep } from "./activity-runs";
import { toolStepLabel } from "./tool-step-label";

/** One step's state in the live checklist: finished, failed, still running, or announced but not started. */
export type ChecklistStepStatus = "done" | "active" | "failed" | "pending";

export interface ChecklistStep {
  id: string;
  label: string;
  status: ChecklistStepStatus;
}

export interface TurnChecklistData {
  steps: ChecklistStep[];
  done: number;
  total: number;
  failed: number;
  /** The step still running, if the turn has one. */
  active: ChecklistStep | undefined;
}

/** A turn's tool steps, in order, from the transcript: only the turn's own steps, never another turn's. */
export function turnSteps(messages: readonly Message[], turnId: string | undefined): Message[] {
  if (!turnId) return [];
  return messages.filter((message) => message.turnId === turnId && isToolStep(message));
}

/** Whether this run of finished steps belongs to the turn still running: the chat is busy and the turn has no answer yet. */
export function isLiveTurnRun(run: readonly Message[], transcript: readonly Message[], busy: boolean): boolean {
  if (!busy || run.length === 0) return false;
  const turnId = run[run.length - 1]?.turnId;
  if (!turnId) return false;
  return !transcript.some((message) => message.turnId === turnId && message.role === "bot" && message.kind === "text" && message.turnTerminal);
}

/** The live checklist for one turn's steps: done, failed and the one still running, in the order they ran.
 * Nothing here produces "pending": the agent does not announce steps before it starts them, so a step only
 * appears once it runs. The state stays in the type for a plan source that lists steps up front. */
export function turnChecklist(steps: readonly Message[]): TurnChecklistData {
  const items = steps.filter(isToolStep).map((message): ChecklistStep => {
    const tool = message.tool!;
    return {
      id: message.id,
      label: toolStepLabel(tool),
      status: tool.ok === true ? "done" : tool.ok === false ? "failed" : "active",
    };
  });
  const done = items.filter((step) => step.status === "done").length;
  const failed = items.filter((step) => step.status === "failed").length;
  return { steps: items, done, total: items.length, failed, active: items.find((step) => step.status === "active") };
}
