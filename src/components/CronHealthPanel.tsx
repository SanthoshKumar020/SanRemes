import { Clock, Pause, TriangleAlert } from "lucide-react";
import { t } from "@/lib/i18n";
import { relativeTime } from "@/lib/memory";
import { cronHealthOf, cronHealthSummary, type CronHealthRow, type ScheduleBucket } from "@/lib/cron-health";
import type { Routine, RoutineRun } from "@/lib/routines";
import { cn } from "@/lib/cn";

const BUCKET_KEY: Record<ScheduleBucket, "cronHealth.bucket.daily" | "cronHealth.bucket.weekly" | "cronHealth.bucket.monthly" | "cronHealth.bucket.other"> = {
  daily: "cronHealth.bucket.daily",
  weekly: "cronHealth.bucket.weekly",
  monthly: "cronHealth.bucket.monthly",
  other: "cronHealth.bucket.other",
};

const STATUS_KEY: Record<NonNullable<CronHealthRow["lastStatus"]>, "cronHealth.status.completed" | "cronHealth.status.failed" | "cronHealth.status.missed" | "cronHealth.status.cancelled"> = {
  completed: "cronHealth.status.completed",
  failed: "cronHealth.status.failed",
  missed: "cronHealth.status.missed",
  cancelled: "cronHealth.status.cancelled",
};

/** Cron health: jobs by schedule, each with its last outcome and how many
 * runs in a row failed. Read-only over the routines and runs the page
 * already holds. */
export function CronHealthPanel({ routines, runs }: { routines: readonly Routine[]; runs: readonly RoutineRun[] }) {
  const rows = cronHealthOf(routines, runs);
  const summary = cronHealthSummary(rows);
  return (
    <section aria-label={t("cronHealth.title")} data-testid="cron-health-panel" className="mb-4 rounded-xl border border-hairline/60 bg-card px-3.5 py-3">
      <div className="flex items-center gap-2">
        <Clock size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
        <h2 className="text-[13px] font-medium leading-[18px] text-ink">{t("cronHealth.title")}</h2>
        <span className="text-[12px] leading-4 text-ink-secondary">{t("cronHealth.subtitle")}</span>
      </div>
      <p className="mt-1.5 text-[12px] leading-4 text-ink-secondary">
        {t("cronHealth.summary", { daily: summary.daily, weekly: summary.weekly, monthly: summary.monthly, other: summary.other })}
        {summary.failing > 0 && ` · ${t("cronHealth.failing", { count: summary.failing })}`}
        {summary.paused > 0 && ` · ${t("cronHealth.paused", { count: summary.paused })}`}
      </p>
      {rows.length === 0 ? (
        <p className="mt-2 text-[13px] text-ink-secondary">{t("cronHealth.empty")}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1.5">
          {rows.map((row) => (
            <li key={row.routineId} className="flex min-w-0 items-center gap-2 rounded-lg bg-raised px-2.5 py-2">
              {row.consecutiveFailures > 0 ? (
                <TriangleAlert size={13} aria-hidden="true" className="shrink-0 text-warning" />
              ) : !row.enabled ? (
                <Pause size={13} aria-hidden="true" className="shrink-0 text-ink-tertiary" />
              ) : (
                <Clock size={13} aria-hidden="true" className="shrink-0 text-ink-tertiary" />
              )}
              <span className="min-w-0 flex-1 truncate text-[12px] leading-4">
                <span className="font-medium text-ink">{row.name}</span>
                <span className="text-ink-secondary"> · {t(BUCKET_KEY[row.bucket])}</span>
                {!row.enabled && <span className="text-ink-secondary"> · {t("cronHealth.pausedJob")}</span>}
              </span>
              <span className={cn("shrink-0 text-[12px] leading-4", row.lastStatus === "failed" || row.lastStatus === "missed" ? "text-danger" : "text-ink-secondary")}>
                {row.lastStatus === null
                  ? t("cronHealth.noRuns")
                  : `${t(STATUS_KEY[row.lastStatus])}${row.lastAt !== null ? ` · ${relativeTime(row.lastAt)}` : ""}`}
                {row.consecutiveFailures > 0 && ` · ${t("cronHealth.failures", { count: row.consecutiveFailures })}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
