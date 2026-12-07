import { rungBlockers } from "../../server/rung.ts";
import type { Task } from "../../shared/tasks";

/** The evidence board for a change's acceptance criteria: which requirements
 * were actually tested, what the results say, and whether they still match
 * what was approved. The sources are the task's own approved tests and test
 * results, with Rung holding "done" until every approved test passes. */

export type CriterionStatus = "passed" | "failed" | "not-run" | "stale";

export interface CriterionRow {
  criterion: string;
  status: CriterionStatus;
}

export type WorkVerdict = "ready" | "blocked" | "untested" | "no-criteria";

export interface WorkEvidence {
  taskId: string;
  title: string;
  state: Task["state"];
  verdict: WorkVerdict;
  blockers: string[];
  rows: CriterionRow[];
}

/** One task's evidence: every approved test with its latest result, plus any
 * result for a test that is no longer approved — a result that no longer
 * matches what was asked for. */
export function showYourWorkFor(task: Pick<Task, "id" | "title" | "state" | "approvedTests" | "testResults">): WorkEvidence {
  const approved = task.approvedTests ?? [];
  const results = task.testResults ?? {};
  const rows: CriterionRow[] = approved.map((test) => ({
    criterion: test,
    status: results[test] === "pass" ? "passed" : results[test] === "fail" ? "failed" : "not-run",
  }));
  for (const test of Object.keys(results)) {
    if (!approved.includes(test)) rows.push({ criterion: test, status: "stale" });
  }
  const blockers = rungBlockers(task);
  const verdict: WorkVerdict =
    approved.length === 0 ? "no-criteria"
    : rows.some((row) => row.status === "failed" || row.status === "stale") ? "blocked"
    : rows.every((row) => row.status === "passed") ? "ready"
    : "untested";
  return { taskId: task.id, title: task.title, state: task.state, verdict, blockers, rows };
}

/** Only the tasks that carry any evidence: approved tests, or results at
 * all. A task with neither has nothing to show. */
export function evidenceBearingTasks(tasks: readonly Pick<Task, "approvedTests" | "testResults">[]): Task[] {
  return tasks.filter((task) => (task.approvedTests?.length ?? 0) > 0 || Object.keys(task.testResults ?? {}).length > 0) as Task[];
}

/** How the board stands: how many changes are ready, held, or untested. */
export function workSummary(items: readonly WorkEvidence[]): { ready: number; blocked: number; untested: number; noCriteria: number } {
  return {
    ready: items.filter((item) => item.verdict === "ready").length,
    blocked: items.filter((item) => item.verdict === "blocked").length,
    untested: items.filter((item) => item.verdict === "untested").length,
    noCriteria: items.filter((item) => item.verdict === "no-criteria").length,
  };
}
