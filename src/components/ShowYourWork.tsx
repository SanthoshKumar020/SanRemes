import { Check, CircleDashed, FileText, TriangleAlert, X } from "lucide-react";
import { t } from "@/lib/i18n";
import { evidenceBearingTasks, showYourWorkFor, workSummary, type CriterionStatus, type WorkVerdict } from "@/lib/show-your-work";
import type { Task } from "../../shared/tasks";
import { cn } from "@/lib/cn";

const STATUS_ICON: Record<CriterionStatus, typeof Check> = {
  passed: Check,
  failed: X,
  "not-run": CircleDashed,
  stale: TriangleAlert,
};

const VERDICT_KEY: Record<WorkVerdict, "showWork.verdict.ready" | "showWork.verdict.blocked" | "showWork.verdict.untested" | "showWork.verdict.noCriteria"> = {
  ready: "showWork.verdict.ready",
  blocked: "showWork.verdict.blocked",
  untested: "showWork.verdict.untested",
  "no-criteria": "showWork.verdict.noCriteria",
};

/** The evidence board for a change's acceptance criteria: which requirements
 * were actually tested, what the results say, and whether they still match
 * what was approved. A result for a test nobody approved any more is stale,
 * not a pass. */
export function ShowYourWork({ tasks }: { tasks: readonly Task[] }) {
  const items = evidenceBearingTasks(tasks).map(showYourWorkFor);
  const summary = workSummary(items);
  return (
    <section aria-label={t("showWork.title")} data-testid="show-your-work" className="mt-6">
      <h2 className="text-[15px] font-semibold leading-6 text-ink">{t("showWork.title")}</h2>
      <p className="mt-0.5 text-[12px] leading-4 text-ink-secondary">{t("showWork.subtitle")}</p>
      {items.length === 0 ? (
        <p className="mt-2 text-[13px] text-ink-secondary">{t("showWork.empty")}</p>
      ) : (
        <>
          <p className="mt-2 text-[12px] leading-4 text-ink-secondary">
            {t("showWork.summary", { ready: summary.ready, blocked: summary.blocked, untested: summary.untested })}
          </p>
          <ul className="mt-2 flex flex-col gap-2">
            {items.map((item) => (
              <li key={item.taskId} className="rounded-xl border border-hairline/60 bg-card px-3.5 py-3">
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-ink">{item.title}</span>
                    <span className={cn(
                      "mt-0.5 block text-[12px] leading-4",
                      item.verdict === "ready" ? "text-success" : item.verdict === "blocked" ? "text-danger" : "text-ink-secondary",
                    )}>
                      {t(VERDICT_KEY[item.verdict])}
                      {item.blockers.length > 0 && ` · ${t("showWork.held", { count: item.blockers.length })}`}
                    </span>
                  </span>
                  <a href={`/api/receipts/task/${encodeURIComponent(item.taskId)}`} download
                    className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[12px] leading-4 text-ink-secondary hover:bg-raised hover:text-ink">
                    <FileText size={12} aria-hidden="true" />
                    {t("showWork.receipt")}
                  </a>
                </div>
                <ul className="mt-2 flex flex-col gap-1">
                  {item.rows.map((row) => {
                    const Icon = STATUS_ICON[row.status];
                    return (
                      <li key={row.criterion} className="flex items-center gap-2 text-[12px] leading-4">
                        <Icon size={13} aria-hidden="true" className={cn(
                          "shrink-0",
                          row.status === "passed" ? "text-success" : row.status === "failed" ? "text-danger" : row.status === "stale" ? "text-warning" : "text-ink-tertiary",
                        )} />
                        <span className="min-w-0 flex-1 truncate text-ink">{row.criterion}</span>
                        <span className="shrink-0 text-ink-secondary">{t(`showWork.status.${row.status}`)}</span>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
