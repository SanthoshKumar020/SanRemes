import { readyBot } from "@/lib/ready-bots";
import { openTeamLibrary } from "@/lib/open-team-library";
import { t } from "@/lib/i18n";
import { useShowThreads } from "@/lib/thread-preferences";
import { openBot, type Action, type Bot, type Message } from "@/state/store";

export type AutoPick = NonNullable<Message["autoPick"]>;

/** Why the Chief routed a request to another bot, with the one-click switch: open the bot when it exists,
 * or open the Templates library on it when it is still a ready-made template. */
export function AutoPickNote({ pick, bots, dispatch }: { pick: AutoPick; bots: readonly Bot[]; dispatch: (action: Action) => void }) {
  const showThreads = useShowThreads();
  const bot = pick.botId ? bots.find((candidate) => candidate.id === pick.botId) : undefined;
  const template = !bot && pick.templateId ? readyBot(pick.templateId) : undefined;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] leading-[18px] text-ink-secondary">
      <span>{t("autoPick.picked", { name: pick.name, reasons: pick.reasons.join("; ") })}</span>
      {bot ? (
        <button type="button" onClick={() => openBot(dispatch, bot, showThreads)}
          className="ui-button ui-button-sm touch:min-h-10">
          {t("autoPick.switchTo", { name: pick.name })}
        </button>
      ) : template ? (
        <button type="button" onClick={() => openTeamLibrary(template.id)}
          className="ui-button ui-button-sm touch:min-h-10">
          {t("autoPick.create", { name: pick.name })}
        </button>
      ) : null}
    </div>
  );
}
