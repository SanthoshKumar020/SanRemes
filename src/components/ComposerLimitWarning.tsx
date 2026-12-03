import { approvalModeFor, modelSwitchNeedsAsk } from "../../shared/approval-mode";
import { BUILT_IN_INSTANCE_DRIVERS } from "@/lib/built-in-instances";
import { COPILOT_FREE_DRIVER, COPILOT_FREE_INSTANCE_ID, copilotFreeSelection } from "@/lib/copilot-free";
import { limitLine, reportsUsage, usageTone, useEngineLimits } from "@/lib/limit-resets";
import { t } from "@/lib/i18n";
import { currentTaskBot, useStore } from "@/state/store";
import { openBotSettings } from "./bot-panel/panel-link";

/** The warning above the composer when the bot's AI is near its usage limit or at it: what is left and when it
 * resets, with the one-click switch to another AI. Silent when the AI reports no usage. */
export function ComposerLimitWarning({ engine, botId, threadId }: { engine: string | undefined; botId: string; threadId: string }) {
  const { dispatch, state } = useStore();
  const limit = useEngineLimits().find((candidate) => candidate.engine === engine);
  if (!reportsUsage(limit) || usageTone(limit) === "fine") return null;
  const switchAi = () => {
    const selection = engine === COPILOT_FREE_INSTANCE_ID ? null : copilotFreeSelection(state.instances);
    const bot = state.bots.find((candidate) => candidate.id === botId);
    const fromDriver = state.instances.find((candidate) => candidate.instanceId === engine)?.driverKind
      ?? BUILT_IN_INSTANCE_DRIVERS[engine ?? ""];
    const needsAsk = Boolean(selection && bot
      && modelSwitchNeedsAsk(approvalModeFor(currentTaskBot(bot, threadId)), fromDriver, COPILOT_FREE_DRIVER));
    if (selection && !needsAsk) {
      dispatch({ type: "setModel", botId, threadId, updateBotDefault: true, selection });
      return;
    }
    openBotSettings(dispatch, "model");
    dispatch({ type: "notice", notice: { kind: "note", botName: null,
      text: t(needsAsk ? "composer.limit.copilotNeedsAsk" : "composer.limit.copilotUnavailable") } });
  };
  return (
    <div className="pointer-events-auto mb-2 flex w-full flex-wrap items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-[12px] text-warning">
      <span className="min-w-0 flex-1">{limitLine(limit, Date.now(), ", ")}</span>
      <button type="button" onClick={switchAi}
        className="shrink-0 font-medium underline underline-offset-2 hover:text-ink">
        {t("composer.limit.switchAi")}
      </button>
    </div>
  );
}
