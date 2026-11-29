import { Check, X } from "lucide-react";

import { firstWinState, firstWinTemplate } from "@/lib/first-win";
import { t } from "@/lib/i18n";
import type { OnboardingStatus } from "@/lib/onboarding";
import { outcomeTemplate } from "@/lib/outcome-templates";
import { useStartOutcome } from "@/lib/start-outcome";
import { useStore } from "@/state/store";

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
  const { state } = useStore();
  const { startTemplate, dialog } = useStartOutcome({ freshBot: true });
  const win = firstWinState(state.bots, record);
  if (!win.started) return null;
  const template = firstWinTemplate(record);
  const title = !win.done
    ? t("clarity.firstWin.runningTitle")
    : template?.id === "clean-csv"
      ? t("clarity.firstWin.doneTitle")
      : template?.outcome ?? t("clarity.firstWin.doneTitle");
  const tryOwnCsv = () => {
    const cleanCsv = outcomeTemplate("clean-csv");
    if (cleanCsv) startTemplate(cleanCsv, { sample: false });
  };
  const startAnother = () => {
    document.querySelector<HTMLElement>('[data-home-section="recommender"]')?.scrollIntoView({ behavior: "smooth", block: "start" });
    document.querySelector<HTMLInputElement>("#recommender-query")?.focus({ preventScroll: true });
  };
  return (
    <section data-home-section="first-win" aria-label={title} className="rounded-xl border border-hairline bg-card p-4">
      <div className="flex items-start gap-3">
        {win.done && <Check size={16} aria-hidden="true" className="mt-1 shrink-0 text-success" />}
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold leading-[22px] text-ink">{title}</h2>
          {win.done && win.detail && <p className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{win.detail}</p>}
          {!win.done && <p className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{t("clarity.firstWin.runningBody")}</p>}
          {win.done && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={tryOwnCsv} className="ui-button ui-button-sm touch:min-h-10">
                {t("clarity.firstWin.tryOwn")}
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
