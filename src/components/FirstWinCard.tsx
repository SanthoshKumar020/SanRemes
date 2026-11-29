import { useState } from "react";
import { Check, X } from "lucide-react";

import { firstWinState, firstWinTemplate } from "@/lib/first-win";
import { t } from "@/lib/i18n";
import type { OnboardingStatus } from "@/lib/onboarding";
import { outcomeTemplate } from "@/lib/outcome-templates";
import { saveTemplateFromOutcome } from "@/lib/saved-templates";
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

export function FirstWinCard({ record, onDismiss }: { record: OnboardingStatus; onDismiss: () => void }) {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const { startTemplate, dialog } = useStartOutcome({ freshBot: true });
  const [templateSaved, setTemplateSaved] = useState(false);
  const win = firstWinState(state.bots, record);
  if (!win.started) return null;
  const template = firstWinTemplate(record);
  const sampleMissing = record.firstWin?.sampleExpected === true && record.firstWin?.sampleAttached !== true;
  const title = win.status === "ready"
    ? template?.id === "clean-csv"
      ? t("clarity.firstWin.doneTitle")
      : template?.outcome ?? t("clarity.firstWin.doneTitle")
    : win.status === "failed"
      ? t("clarity.firstWin.failedTitle")
      : win.status === "needs-input"
        ? t("clarity.firstWin.needsInputTitle")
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
            : t("clarity.firstWin.needsInputNoResultBody")
        : t("clarity.firstWin.runningBody");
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
    saveTemplateFromOutcome(template);
    setTemplateSaved(true);
  };
  return (
    <section data-home-section="first-win" aria-label={title} className="rounded-xl border border-hairline bg-card p-4">
      <div className="flex items-start gap-3">
        {win.done && <Check size={16} aria-hidden="true" className="mt-1 shrink-0 text-success" />}
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold leading-[22px] text-ink">{title}</h2>
          {body && <p className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{body}</p>}
          {win.done && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={tryOwnCsv} className="ui-button ui-button-sm touch:min-h-10">
                {t("clarity.firstWin.tryOwn")}
              </button>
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
