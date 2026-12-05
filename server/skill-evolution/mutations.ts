import type { GepaCandidate, GepaFeedback, GepaProposerArgs } from "./gepa.ts";
import type { GepaTask } from "./tasks.ts";

/**
 * A deterministic reflective proposer: each failing task maps to one mutation,
 * the sentence that satisfies it, appended to the current text. No model call,
 * no network, no randomness — the same feedback always yields the same variants.
 * An LLM proposer can replace this function wherever a GepaProposer is accepted.
 */
export function reflectiveMutations(args: GepaProposerArgs): GepaCandidate[] {
  const failing = args.failing;
  const byId = new Map<string, GepaTask>(args.tasks.map((task) => [task.id, task]));
  const lowered = args.current.toLowerCase();
  const candidates: GepaCandidate[] = [];
  for (const taskId of failing) {
    if (candidates.length >= args.candidatesPerRound) break;
    const task = byId.get(taskId);
    if (!task) continue;
    if (lowered.includes(task.marker.toLowerCase())) continue;
    const text = `${args.current} ${task.element}`;
    candidates.push({
      text,
      rationale: `Adds the missing element for ${task.id}: ${task.requirement}.`,
      predicted: [task.id],
    });
  }
  if (candidates.length === 0) {
    candidates.push({
      text: args.current,
      rationale: "No mutation applies: every failing task already has its element, or nothing is failing.",
      predicted: [],
    });
  }
  return candidates;
}

/** Builds the reflective feedback for the next round from the tasks a candidate failed. */
export function feedbackFromFailures(
  tasks: readonly GepaTask[],
  failedTaskIds: readonly string[],
  notes: readonly string[],
): GepaFeedback[] {
  const byId = new Map<string, GepaTask>(tasks.map((task) => [task.id, task]));
  return failedTaskIds.map((taskId, index) => ({
    taskId,
    note: notes[index] ?? `missing: ${byId.get(taskId)?.requirement ?? taskId}`,
  }));
}
