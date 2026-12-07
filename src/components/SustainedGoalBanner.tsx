import { Target } from "lucide-react";

import { t } from "@/lib/i18n";
import { useSustainedGoal } from "@/lib/sustained-goals";

/** The thread's active sustained goal, under the header, with its Complete action. */
export function SustainedGoalBanner({ threadId }: { threadId: string }) {
  const { entry, completing, failed, complete } = useSustainedGoal(threadId);
  if (!entry) return null;
  return (
    <div className="mx-5 mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-hairline/40 bg-inset px-3 py-2 text-[12px] text-ink-secondary">
      <Target size={14} aria-hidden="true" className="shrink-0 text-accent" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium text-ink">{t("clarity.goals.sustainedGoal")}: </span>
        <span dir="auto">{entry.goal.title}</span>
      </span>
      {failed && <span className="text-danger">{t("clarity.goals.completeFailed")}</span>}
      <button
        type="button"
        disabled={completing}
        onClick={() => void complete()}
        className="rounded px-2 py-1 text-accent hover:bg-raised disabled:opacity-50"
      >
        {t("clarity.goals.complete")}
      </button>
    </div>
  );
}
