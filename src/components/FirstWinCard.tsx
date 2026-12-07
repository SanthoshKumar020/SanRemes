import { useState } from "react";
import { Check, Hand, Loader2, X, XCircle } from "lucide-react";

import { cn } from "@/lib/cn";
import { firstWinState, firstWinTemplate, type FirstWinStatus } from "@/lib/first-win";
import { t } from "@/lib/i18n";
import type { OnboardingStatus } from "@/lib/onboarding";
import { outcomeTemplate } from "@/lib/outcome-templates";
import { firstSentPrompt, saveTemplateFromOutcome } from "@/lib/saved-templates";
import { useStartOutcome } from "@/lib/start-outcome";
import { useShowThreads } from "@/lib/thread-preferences";
import { openBot, useStore } from "@/state/store";

const FIRST_WIN_DISMISSED_KEY = "sanremes-first-win-dismissed";

export function firstWinDismissed(): boolean {
  try {
    return globalThis.localStorage?.getItem(FIRST_WIN_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissFirstWin(): void {
  try {
    globalThis.localStorage?.setItem(FIRST_WIN_DISMISSED_KEY, "1");
  } catch {
  }
}

type StepState = "done" | "current" | "waiting" | "failed" | "todo";

/** Where the first job honestly is: started, working, result — never a result before one exists. */
export function firstWinSteps(status: FirstWinStatus): StepState[] {
  if (status === "ready") return ["done", "done", "done"];
  if (status === "needs-input") return ["done", "waiting", "todo"];
  if (status === "failed") return ["done", "failed", "todo"];
  return ["done", "current", "todo"];
}

const STEP_KEYS = [
  "clarity.firstWin.steps.started",
  "clarity.firstWin.steps.working",
  "clarity.firstWin.steps.result",
] as const;

function FirstWinSteps({ status }: { status: FirstWinStatus }) {
  const steps = firstWinSteps(status);
  return (
    <ol className="mt-3 flex items-center gap-1" data-first-win-steps="">
      {steps.map((state, index) => (
        <li key={STEP_KEYS[index]} aria-current={state === "current" || state === "waiting" ? "step" : undefined}
          className="flex min-w-0 flex-1 items-center gap-1.5">
          <span className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-full",
            state === "done" && "bg-success text-success-ink",
            state === "current" && "bg-accent text-accent-ink",
            state === "waiting" && "bg-warning/15 text-warning",
            state === "failed" && "bg-danger text-danger-ink",
            state === "todo" && "bg-inset text-ink-tertiary",
          )}>
            {state === "done" ? <Check size={12} aria-hidden="true" />
              : state === "current" ? <Loader2 size={12} aria-hidden="true" className="animate-spin" />
              : state === "waiting" ? <Hand size={12} aria-hidden="true" />
              : state === "failed" ? <XCircle size={12} aria-hidden="true" />
              : <span aria-hidden="true" className="size-1.5 rounded-full bg-ink-tertiary" />}
          </span>
          <span className={cn(
            "min-w-0 truncate text-[12px] leading-4",
            state === "done" && "text-ink-secondary",
            state === "current" && "font-medium text-ink",
            state === "waiting" && "font-medium text-warning",
            state === "failed" && "font-medium text-danger",
            state === "todo" && "text-ink-tertiary",
          )}>
            {t(STEP_KEYS[index]!)}
          </span>
          {index < steps.length - 1 && <span aria-hidden="true" className="mx-0.5 h-px min-w-2 flex-1 bg-hairline" />}
        </li>
      ))}
    </ol>
  );
}

export function FirstWinCard({ record, onDismiss }: { record: OnboardingStatus; onDismiss: () => void }) {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const { startTemplate, dialog } = useStartOutcome({ freshBot: true });
  const [templateSaved, setTemplateSaved] = useState(false);
  const win = firstWinState(state.bots, record);
  if (!win.started) return null;
  const template = firstWinTemplate(record);
  const sampleMissing = record.firstWin?.sampleExpected === true && record.firstWin?.sampleAttached !== true;
  const isCsvJob = template?.id === "clean-csv";
  const title = win.status === "ready"
    ? isCsvJob
      ? t("clarity.firstWin.doneTitle")
      : template?.outcome ?? t("clarity.firstWin.doneTitle")
    : win.status === "failed"
      ? t("clarity.firstWin.failedTitle")
      : win.status === "needs-input"
        ? isCsvJob ? t("clarity.firstWin.needsInputTitle") : t("clarity.firstWin.needsInputTitleOther")
        : t("clarity.firstWin.runningTitle");
  const body = win.status === "ready"
    ? win.detail
    : win.status === "failed"
      ? t("clarity.firstWin.failedBody")
      : win.status === "needs-input"
        ? sampleMissing
          ? t("clarity.firstWin.needsInputSampleBody")
          : win.detail
            ? win.detail
            : isCsvJob ? t("clarity.firstWin.needsInputNoResultBody") : t("clarity.firstWin.needsInputNoResultBodyOther")
        : isCsvJob ? t("clarity.firstWin.runningBody") : t("clarity.firstWin.runningBodyOther", { name: template?.name ?? "your first job" });
  const tryOwnCsv = () => {
    const cleanCsv = outcomeTemplate("clean-csv");
    if (cleanCsv) startTemplate(cleanCsv, { sample: false });
  };
  const startAnother = () => {
    document.querySelector<HTMLElement>('[data-home-section="recommender"]')?.scrollIntoView({ behavior: "smooth", block: "start" });
    document.querySelector<HTMLInputElement>("#recommender-query")?.focus({ preventScroll: true });
  };
  const openChat = () => {
    const bot = win.botId ? state.bots.find((candidate) => candidate.id === win.botId) : undefined;
    if (bot) openBot(dispatch, bot, showThreads);
  };
  const tryAgain = () => {
    if (template) startTemplate(template, { sample: true });
  };
  const saveAsTemplate = () => {
    if (!template) return;
    const bot = win.botId ? state.bots.find((candidate) => candidate.id === win.botId) : undefined;
    const firstTask = bot ? firstSentPrompt(bot.messages ?? []) : undefined;
    saveTemplateFromOutcome(template, firstTask ? { firstTask } : undefined);
    setTemplateSaved(true);
  };
  return (
    <section data-home-section="first-win" aria-label={title}
      className={cn("rounded-xl border p-4", win.done ? "border-success/40 bg-success/5" : "border-hairline bg-card")}>
      <div className="flex items-start gap-3">
        {win.done && (
          <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success text-success-ink">
            <Check size={14} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold leading-[22px] text-ink">{title}</h2>
          {body && <p className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{body}</p>}
          <FirstWinSteps status={win.status} />
          {win.done && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={openChat} className="ui-button ui-button-sm ui-button-primary touch:min-h-10">
                {t("clarity.firstWin.viewResult")}
              </button>
              {isCsvJob && (
                <button type="button" onClick={tryOwnCsv} className="ui-button ui-button-sm touch:min-h-10">
                  {t("clarity.firstWin.tryOwn")}
                </button>
              )}
              <button type="button" onClick={startAnother} className="ui-button ui-button-sm touch:min-h-10">
                {t("clarity.firstWin.another")}
              </button>
              {template && (
                <button type="button" disabled={templateSaved} onClick={saveAsTemplate} className="ui-button ui-button-sm touch:min-h-10">
                  {templateSaved ? t("results.savedAsTemplate") : t("results.saveAsTemplate")}
                </button>
              )}
            </div>
          )}
          {win.status === "needs-input" && win.botId && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={openChat} className="ui-button ui-button-sm touch:min-h-10">
                {sampleMissing ? t("clarity.firstWin.attachCsv") : t("clarity.firstWin.openChat")}
              </button>
            </div>
          )}
          {win.status === "failed" && template && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={tryAgain} className="ui-button ui-button-sm touch:min-h-10">
                {t("clarity.firstWin.tryAgain")}
              </button>
              <button type="button" onClick={startAnother} className="ui-button ui-button-sm touch:min-h-10">
                {t("clarity.firstWin.another")}
              </button>
            </div>
          )}
        </div>
        <button type="button" aria-label={t("clarity.firstWin.dismiss")} title={t("clarity.firstWin.dismiss")} onClick={() => onDismiss()}
          className="flex size-8 shrink-0 touch:size-10 items-center justify-center rounded-full text-ink-secondary hover:bg-ink/[0.06] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {dialog}
    </section>
  );
}
