// Moving a step of a saved workflow: the order is the workflow, so a move that would break it is refused instead of
// saved. A step that belongs to a case of a decide step must stay after that decide step, which the workflow schema
// already requires; a move that breaks it comes back as "invalid-order".
import { workflowSchema, type Workflow } from "./format.ts";

export type ReorderError = "out-of-range" | "invalid-order";

export function reorderWorkflowSteps(workflow: Workflow, from: number, to: number): { workflow: Workflow } | { error: ReorderError } {
  if (from < 0 || from >= workflow.steps.length || to < 0 || to >= workflow.steps.length) return { error: "out-of-range" };
  if (from === to) return { workflow };
  const steps = [...workflow.steps];
  const [moved] = steps.splice(from, 1);
  steps.splice(to, 0, moved!);
  const checked = workflowSchema.safeParse({ ...workflow, steps });
  if (!checked.success) return { error: "invalid-order" };
  return { workflow: checked.data };
}
