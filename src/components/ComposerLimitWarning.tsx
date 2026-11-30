import { limitLine, reportsUsage, usageTone, useEngineLimits } from "@/lib/limit-resets";
import { t } from "@/lib/i18n";
import { useStore } from "@/state/store";
import { openBotSettings } from "./bot-panel/panel-link";

/** The warning above the composer when the bot's AI is near its usage limit or at it: what is left and when it
 * resets, with the one-click switch to another AI. Silent when the AI reports no usage. */
export function ComposerLimitWarning({ engine }: { engine: string | undefined }) {
  const { dispatch } = useStore();
  const limit = useEngineLimits().find((candidate) => candidate.engine === engine);
  if (!reportsUsage(limit) || usageTone(limit) === "fine") return null;
  return (
    <div className="pointer-events-auto mb-2 flex w-full flex-wrap items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[12px] text-warning">
      <span className="min-w-0 flex-1">{limitLine(limit, Date.now(), ", ")}</span>
      <button type="button" onClick={() => openBotSettings(dispatch, "model")}
        className="shrink-0 font-medium underline underline-offset-2 hover:text-ink">
        {t("composer.limit.switchAi")}
      </button>
    </div>
  );
}
