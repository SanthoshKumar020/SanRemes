import { isCountedSkip, type Routine, type RoutineRun, type RoutineSchedule } from "./routines";

/** Cron health, read-only over the routines and runs the app already holds:
 * jobs grouped by schedule, each with its last outcome and how many runs in
 * a row failed. A cancelled run neither counts nor ends a failure streak,
 * and a routine with no runs yet says so instead of showing a made-up
 * outcome. The streak rule mirrors server/routine-health.ts. */

export type ScheduleBucket = "daily" | "weekly" | "monthly" | "other";

const specific = (field: string | undefined): boolean =>
  field !== undefined && field !== "*" && !field.startsWith("*/");

/** Daily, weekly or monthly from the schedule itself: a daily schedule on
 * fewer than seven weekdays is weekly, a cron line naming a day of the month
 * is monthly, one naming a weekday is weekly. Intervals, one-offs and limit
 * resets have no daily/weekly/monthly rhythm, so they read as other. */
export function scheduleBucket(schedule: RoutineSchedule): ScheduleBucket {
  if (schedule.type === "daily") return schedule.weekdays.length >= 7 ? "daily" : "weekly";
  if (schedule.type === "cron") {
    const fields = schedule.expression.trim().split(/\s+/);
    const parts = fields.length > 5 ? fields.slice(-5) : fields;
    const [, , dayOfMonth, , dayOfWeek] = parts;
    if (specific(dayOfMonth)) return "monthly";
    if (specific(dayOfWeek)) return "weekly";
    return "daily";
  }
  return "other";
}

const ENDED_STATUSES = ["completed", "failed", "missed", "cancelled"] as const;
/** The only outcomes a health row can report: only ended runs are considered. */
export type CronHealthStatus = (typeof ENDED_STATUSES)[number];

export interface CronHealthRow {
  routineId: string;
  name: string;
  bucket: ScheduleBucket;
  enabled: boolean;
  lastStatus: CronHealthStatus | null;
  lastAt: number | null;
  consecutiveFailures: number;
}

const ENDED = new Set<RoutineRun["status"]>(ENDED_STATUSES);

type EndedRun = RoutineRun & { status: CronHealthStatus };

const isEndedRun = (run: RoutineRun): run is EndedRun => ENDED.has(run.status);

export function cronHealthOf(
  routines: readonly Routine[],
  runs: readonly RoutineRun[],
): CronHealthRow[] {
  const ended = new Map<string, EndedRun[]>();
  for (const run of runs) {
    if (!isEndedRun(run) || isCountedSkip(run)) continue;
    const rows = ended.get(run.routineId);
    if (rows) rows.push(run); else ended.set(run.routineId, [run]);
  }
  const rows: CronHealthRow[] = routines.map((routine) => {
    const history = (ended.get(routine.id) ?? []).slice().sort((a, b) => (b.finishedAt ?? b.createdAt) - (a.finishedAt ?? a.createdAt) || b.createdAt - a.createdAt);
    let consecutiveFailures = 0;
    for (const run of history) {
      if (run.status === "completed") break;
      if (run.status !== "cancelled") consecutiveFailures += 1;
    }
    const last = history[0];
    return {
      routineId: routine.id,
      name: routine.name,
      bucket: scheduleBucket(routine.schedule),
      enabled: routine.enabled,
      lastStatus: last?.status ?? null,
      lastAt: last ? (last.finishedAt ?? last.createdAt) : null,
      consecutiveFailures,
    };
  });
  return rows.sort((a, b) => b.consecutiveFailures - a.consecutiveFailures || (b.lastAt ?? 0) - (a.lastAt ?? 0));
}

export function cronHealthSummary(rows: readonly CronHealthRow[]): {
  daily: number;
  weekly: number;
  monthly: number;
  other: number;
  failing: number;
  paused: number;
} {
  return {
    daily: rows.filter((row) => row.bucket === "daily").length,
    weekly: rows.filter((row) => row.bucket === "weekly").length,
    monthly: rows.filter((row) => row.bucket === "monthly").length,
    other: rows.filter((row) => row.bucket === "other").length,
    failing: rows.filter((row) => row.consecutiveFailures > 0).length,
    paused: rows.filter((row) => !row.enabled).length,
  };
}
