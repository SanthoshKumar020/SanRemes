// Rung: no "done" until the tests the person approved pass. A task with no approved
// tests is unaffected; one with approved tests stays held until each has a passing result.
import type { Task } from "../shared/tasks.ts";

/** Approved tests with no passing result: the task cannot be marked done until these pass. */
export function rungBlockers(task: Pick<Task, "approvedTests" | "testResults">): string[] {
  const approved = task.approvedTests ?? [];
  if (approved.length === 0) return [];
  return approved.filter((test) => task.testResults?.[test] !== "pass");
}
