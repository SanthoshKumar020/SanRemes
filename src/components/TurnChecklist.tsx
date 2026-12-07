import { ChevronRight, ListChecks } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { TurnChecklistData } from "@/lib/turn-checklist";

/** The live checklist for the turn still running: how many of its steps are done, which step it is on, and the
 * steps themselves underneath, each with its own state. The card replaces the finished run's summary while the
 * turn runs; once the turn has its answer the run folds away as before. */
export function TurnChecklist({ data, children }: { data: TurnChecklistData; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const detailsId = useId();
  return (
    <div
      data-turn-checklist
      role="region"
      aria-label={t("turnChecklist.label")}
      className="flex w-full flex-col gap-1 rounded-xl border border-hairline/40 bg-panel px-3 py-2"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        title={t(open ? "turnChecklist.hideSteps" : "turnChecklist.showSteps")}
        onClick={() => setOpen((value) => !value)}
        className="flex min-w-0 items-center gap-2 rounded-lg text-left text-[13px] text-ink-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        <ListChecks size={14} className="shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate font-medium leading-5 text-ink">
          {t("turnChecklist.doneOf", { done: data.done, total: data.total })}
          {data.failed > 0 && <span className="text-danger"> · {t("turnChecklist.failedCount", { count: data.failed })}</span>}
        </span>
        <ChevronRight size={13} className={cn("ml-auto shrink-0", open && "rotate-90")} aria-hidden="true" />
      </button>
      {data.active && (
        <div className="flex min-w-0 items-center gap-2 ps-[22px] text-[13px] leading-5 text-ink-secondary">
          <span className="min-w-0 truncate">{t("turnChecklist.workingOn", { step: data.active.label })}</span>
        </div>
      )}
      <div id={detailsId} hidden={!open} className="flex flex-col gap-1">
        {children}
      </div>
    </div>
  );
}
