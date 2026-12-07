import { isRoutineProblemRun, type Routine, type RoutineRun } from "./routines";
import type { RunningTaskRow } from "./running-tasks";
import type { Task } from "../../shared/tasks";

/** A wait counts as stalled after this long with no answer. */
export const STALLED_AFTER_MS = 30 * 60_000;

/** Live rows parked on an answer past the stall window, oldest first. */
export function stalledRows(rows: readonly RunningTaskRow[], now: number = Date.now()): RunningTaskRow[] {
  return rows
    .filter((row) => row.state === "waiting" && row.startedAt !== undefined && now - row.startedAt >= STALLED_AFTER_MS)
    .slice()
    .sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
}

/** Routine runs that went wrong or stopped on the person, newest first. */
export function problemRuns(runs: readonly RoutineRun[]): RoutineRun[] {
  return runs
    .filter((run) => isRoutineProblemRun(run) || run.goalStatus === "needs-input" || run.goalStatus === "paused")
    .slice()
    .sort((a, b) => (b.startedAt ?? b.scheduledFor) - (a.startedAt ?? a.scheduledFor));
}

/** Routines switched off, so their runs never start. */
export function pausedRoutines(routines: readonly Routine[]): Routine[] {
  return routines.filter((routine) => routine.enabled === false);
}

/** Ticketed tasks that failed and sit un-requeued, newest first. */
export function failedTasks(tasks: readonly Task[]): Task[] {
  return tasks
    .filter((task) => task.state === "failed")
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt);
}
