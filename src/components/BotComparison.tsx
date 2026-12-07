import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";

import { t } from "@/lib/i18n";
import { compareProblem, compareSides } from "@/lib/bot-compare";
import { useShowThreads } from "@/lib/thread-preferences";
import { openBot, useStore } from "@/state/store";
import { Select } from "./Select";

/** The same task, sent to two bots through the normal send path, with both answers read side by side. */
export function BotComparison() {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const [botAId, setBotAId] = useState("");
  const [botBId, setBotBId] = useState("");
  const [task, setTask] = useState("");
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [problem, setProblem] = useState<"sameBot" | "blankTask" | null>(null);
  const bots = state.bots.filter((bot) => !bot.hidden);
  const botA = bots.find((bot) => bot.id === botAId);
  const botB = bots.find((bot) => bot.id === botBId);
  const sides = sentAt !== null && botA && botB ? compareSides([botA, botB], sentAt) : [];

  const run = () => {
    const found = compareProblem(botAId, botBId, task);
    setProblem(found);
    if (found || !botA || !botB) return;
    const at = Date.now();
    dispatch({ type: "send", botId: botA.id, text: task.trim(), threadId: botA.threadId });
    dispatch({ type: "send", botId: botB.id, text: task.trim(), threadId: botB.threadId });
    setSentAt(at);
  };

  return (
    <section aria-label={t("growth.compare.title")} className="flex flex-col gap-3">
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("growth.compare.title")}</h2>
      <p className="text-[13px] leading-[18px] text-ink-secondary">{t("growth.compare.body")}</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-[13px] leading-[18px] text-ink">
          {t("growth.compare.botA")}
          <Select value={botAId} onChange={(event) => setBotAId(event.currentTarget.value)}>
            <option value="">{t("growth.compare.botA")}</option>
            {bots.map((bot) => <option key={bot.id} value={bot.id}>{bot.name}</option>)}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-[13px] leading-[18px] text-ink">
          {t("growth.compare.botB")}
          <Select value={botBId} onChange={(event) => setBotBId(event.currentTarget.value)}>
            <option value="">{t("growth.compare.botB")}</option>
            {bots.map((bot) => <option key={bot.id} value={bot.id}>{bot.name}</option>)}
          </Select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-[13px] leading-[18px] text-ink">
        {t("growth.compare.taskLabel")}
        <textarea value={task} onChange={(event) => setTask(event.currentTarget.value)}
          placeholder={t("growth.compare.taskPlaceholder")} rows={3}
          className="rounded-xl border border-hairline bg-card p-3 text-[13px] leading-[18px] text-ink" />
      </label>
      {problem === "sameBot" && <p role="alert" className="text-[13px] leading-[18px] text-danger">{t("growth.compare.sameBot")}</p>}
      {problem === "blankTask" && <p role="alert" className="text-[13px] leading-[18px] text-danger">{t("growth.compare.blankTask")}</p>}
      <div>
        <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={run}>
          <ArrowLeftRight size={16} aria-hidden="true" />
          {t("growth.compare.run")}
        </button>
      </div>
      {sides.length === 0 ? (
        <p className="text-[13px] leading-[18px] text-ink-secondary">{t("growth.compare.empty")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {sides.map((side) => (
            <article key={side.bot.id} className="rounded-xl border border-hairline bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 dir="auto" className="truncate text-[13px] font-medium leading-[18px] text-ink">{side.bot.name}</h3>
                <button type="button" className="ui-button ui-button-sm shrink-0 touch:min-h-10"
                  onClick={() => openBot(dispatch, side.bot, showThreads)}>
                  {t("growth.compare.openChat")}
                </button>
              </div>
              {side.reply ? (
                <p dir="auto" className="mt-2 whitespace-pre-wrap text-[13px] leading-[18px] text-ink">{side.reply.text}</p>
              ) : (
                <p className="mt-2 text-[13px] leading-[18px] text-ink-secondary">{t("growth.compare.waiting")}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
