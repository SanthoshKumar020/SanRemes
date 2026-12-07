import { useRef } from "react";

import { api, useStore, type Bot } from "@/state/store";
import { usePowerMode } from "@/lib/interface-mode";
import { startInChat } from "@/lib/clarity-create";
import { focusComposer } from "@/lib/focus-composer";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import { BotAvatar } from "./Avatar";
import { RenameTitle } from "./RenameTitle";

const STARTER_CHIPS: ReadonlyArray<LocaleKey> = ["chat.starter.understand", "chat.starter.build", "chat.starter.fix"];

/** A chat with no messages yet: the bot, its name (renamable in Power) and what it is for, with one action that
 * puts the keyboard in the message field. */
export function EmptyChat({ bot }: { bot: Bot }) {
  const { dispatch } = useStore();
  const power = usePowerMode();
  const rootRef = useRef<HTMLDivElement>(null);
  const fillStarter = (key: LocaleKey) => {
    startInChat(`bot:${bot.id}:${bot.threadId}`, t(key));
  };
  return (
    <div ref={rootRef} className="flex flex-1 flex-col items-center justify-center gap-3 py-24 text-center">
      <BotAvatar bot={bot} state="idle" size={64} motion="none" motionKey={0} />
      {!power ? <div className="text-[17px] font-semibold text-ink">{bot.name}</div> : <RenameTitle
        value={bot.name}
        onCommit={(name) => {
          if (window.ogb?.remoteClient?.active) {
            void api(`/api/bots/${bot.id}/profile`, { method: "PATCH", body: JSON.stringify({ name }) })
              .then(({ bot: updated }) => dispatch({ type: "botPatched", bot: updated }))
              .catch((cause) => dispatch({ type: "error", message: cause instanceof Error ? cause.message : String(cause) }));
          } else {
            dispatch({ type: "updateBot", botId: bot.id, patch: { name } });
          }
        }}
        className="text-[17px] font-semibold text-ink"
        inputClassName="rounded bg-inset px-1.5 py-0.5 text-center text-[17px] font-semibold"
      />}
      <div className="max-w-[360px] text-[13px] leading-[18px] text-ink-secondary">
        {bot.description || t("chat.emptyPrompt")}
      </div>
      <div className="flex max-w-[360px] flex-wrap items-center justify-center gap-2">
        {STARTER_CHIPS.map((key) => (
          <button key={key} type="button" className="ui-pill" aria-label={t(key)} onClick={() => fillStarter(key)}>
            {t(key)}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => focusComposer(rootRef.current)}
        className="ui-button ui-button-primary ui-button-pill mt-1"
      >
        {t("clarity.chat.emptyAction")}
      </button>
    </div>
  );
}
