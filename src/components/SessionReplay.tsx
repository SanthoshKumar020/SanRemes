import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, GitBranch } from "lucide-react";

import { t } from "@/lib/i18n";
import { relativeTime } from "@/lib/memory";
import { branchPrompt, listReplaySteps, type ReplayStep } from "@/lib/session-replay";
import { currentComposerDraftId, startInChat } from "@/lib/clarity-create";
import { api, useStore } from "@/state/store";

/** A replay of one chat's recorded browser steps: the screenshot from each step, in order,
 * with a branch that re-runs the session from the step on screen. Only browser steps are
 * recorded, so a session that never used the browser has nothing to replay. */
export function SessionReplay({ bot }: { bot: { id: string; threadId: string; name: string } }) {
  const { state, dispatch } = useStore();
  const [steps, setSteps] = useState<ReplayStep[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [at, setAt] = useState(0);
  const [branched, setBranched] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    setSteps(null);
    setLoadError(false);
    setAt(0);
    setBranched(null);
    listReplaySteps(bot.threadId, (path) => api(path))
      .then((found) => {
        if (alive) setSteps(found);
      })
      .catch(() => {
        if (alive) {
          setSteps([]);
          setLoadError(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [bot.threadId, reload]);

  if (steps === null) {
    return <p role="status" className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.replay.loading")}</p>;
  }
  if (loadError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-[13px] leading-[18px] text-danger">{t("clarity.replay.loadFailed")}</p>
        <button type="button" onClick={() => setReload((n) => n + 1)} className="ui-button ui-button-sm">
          {t("clarity.replay.retry")}
        </button>
      </div>
    );
  }
  if (steps.length === 0) {
    return <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.replay.empty")}</p>;
  }
  const step = steps[Math.min(at, steps.length - 1)]!;
  const draftId = currentComposerDraftId(state);
  const branch = () => {
    if (!draftId) return;
    startInChat(draftId, branchPrompt(step));
    setBranched(step.step);
    dispatch({ type: "toggleComputer", open: false });
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.replay.line")}</p>
      <div className="flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-xl bg-card">
        {step.imageUrl ? (
          <img src={step.imageUrl} alt={step.action} className="h-full w-full object-contain" />
        ) : (
          <p className="px-4 text-center text-[13px] text-ink-secondary">{t("clarity.replay.noScreenshot")}</p>
        )}
      </div>
      <div>
        <p className="text-[14px] font-medium text-ink">{step.action}</p>
        <p className="mt-0.5 text-[12px] text-ink-secondary">
          {t("clarity.replay.stepOf", { step: step.step, total: steps.length })}
          {` · ${relativeTime(step.at)}`}
          {!step.ok ? ` · ${t("clarity.replay.failedStep")}` : ""}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => { setAt((n) => Math.max(0, n - 1)); setBranched(null); }}
          disabled={at <= 0}
          className="ui-button ui-button-sm disabled:opacity-50"
        >
          <ChevronLeft size={14} aria-hidden="true" />
          {t("clarity.replay.previous")}
        </button>
        <button
          type="button"
          onClick={() => { setAt((n) => Math.min(steps.length - 1, n + 1)); setBranched(null); }}
          disabled={at >= steps.length - 1}
          className="ui-button ui-button-sm disabled:opacity-50"
        >
          {t("clarity.replay.next")}
          <ChevronRight size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={branch}
          disabled={!draftId}
          title={!draftId ? t("clarity.replay.noChat") : undefined}
          className="ui-button ui-button-sm ui-button-primary disabled:opacity-50"
        >
          <GitBranch size={14} aria-hidden="true" />
          {t("clarity.replay.branch")}
        </button>
      </div>
      {branched !== null && (
        <p role="status" className="text-[13px] text-ink-secondary">{t("clarity.replay.branched", { step: branched })}</p>
      )}
      {!draftId && <p className="text-[13px] text-ink-secondary">{t("clarity.replay.noChat")}</p>}
    </div>
  );
}
