import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Search, Users } from "lucide-react";

import { stoppedAtBotLimit } from "@/lib/bot-limit";
import { t } from "@/lib/i18n";
import { OUTCOME_TEMPLATES, type OutcomeTemplate } from "@/lib/outcome-templates";
import { readyBot, readyBotCopy } from "@/lib/ready-bots";
import { recommend, type Recommendation } from "@/lib/recommend";
import { attachThread, useSystems } from "@/lib/systems";
import { useShowThreads } from "@/lib/thread-preferences";
import { openBot, useStore, type Bot as StoreBot } from "@/state/store";
import { SanRemesAvatar } from "./Avatar";
import { NewBotDialog } from "./lazy-screens";

/** Home's way in: describe the job in plain words and get the closest bots and teams, or start with a
 * finished job whose first step is already written. */
export function RecommenderSection() {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const { systems, loading: systemsLoading } = useSystems();
  const [query, setQuery] = useState("");
  const [addingBotId, setAddingBotId] = useState<string | null>(null);
  const [pendingFirstTask, setPendingFirstTask] = useState<string | null>(null);
  const [systemBusyId, setSystemBusyId] = useState<string | null>(null);
  const [useError, setUseError] = useState("");
  const bots = state.bots.filter((bot) => !bot.hidden);
  const selected = bots.find((bot) => bot.id === state.selectedId) ?? bots[0] ?? null;
  const recommendations = useMemo(() => recommend(query, systems), [query, systems]);
  const described = query.trim().length > 0;

  const sendFirst = (bot: StoreBot, text: string) => {
    dispatch({ type: "send", botId: bot.id, text, threadId: bot.threadId });
    openBot(dispatch, bot, showThreads);
  };

  const startSystemOn = async (bot: StoreBot, systemId: string, firstTask: string | null) => {
    setSystemBusyId(systemId);
    setUseError("");
    try {
      await attachThread(bot.threadId, systemId);
      if (firstTask) sendFirst(bot, firstTask);
      else openBot(dispatch, bot, showThreads);
    } catch {
      setUseError(t("clarity.systems.useFailed"));
    } finally {
      setSystemBusyId(null);
    }
  };

  const startSystem = (systemId: string, firstTask: string | null) => {
    if (!selected) {
      dispatch({ type: "newBot", onCreated: (bot) => void startSystemOn(bot, systemId, firstTask) });
      return;
    }
    void startSystemOn(selected, systemId, firstTask);
  };

  const startBot = (botId: string, firstTask: string | null) => {
    if (stoppedAtBotLimit(state)) return;
    setPendingFirstTask(firstTask);
    setAddingBotId(botId);
  };

  const startRecommendation = (recommendation: Recommendation) => {
    if (recommendation.kind === "bot") startBot(recommendation.id, null);
    else startSystem(recommendation.id, null);
  };

  const startTemplate = (template: OutcomeTemplate) => {
    if (template.kind === "bot") startBot(template.targetId, template.firstTask);
    else startSystem(template.targetId, template.firstTask);
  };

  const onBotCreated = (bot: StoreBot) => {
    const firstTask = pendingFirstTask;
    setPendingFirstTask(null);
    if (firstTask) sendFirst(bot, firstTask);
  };

  const closeDialog = () => {
    setAddingBotId(null);
    setPendingFirstTask(null);
  };

  return (
    <section data-home-section="recommender" aria-label={t("clarity.recommend.title")}>
      <label htmlFor="recommender-query" className="block text-[17px] font-semibold leading-6 text-ink">
        {t("clarity.recommend.title")}
      </label>
      <div className="mt-2 flex h-9 w-full items-center gap-2.5 rounded-lg bg-inset px-3">
        <Search size={16} className="shrink-0 text-ink-secondary" aria-hidden="true" />
        <input id="recommender-query" value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder={t("clarity.recommend.placeholder")} dir="auto"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-ink placeholder:text-ink-tertiary focus:outline-none" />
      </div>

      {described && recommendations.length > 0 && (
        <div className="mt-3">
          <h3 className="mb-2 text-[12px] font-medium text-ink-secondary">{t("clarity.recommend.suggested")}</h3>
          <ul className="flex flex-col gap-2">
            {recommendations.map((recommendation) => (
              <RecommendationRow key={`${recommendation.kind}:${recommendation.id}`} recommendation={recommendation}
                busy={systemBusyId === recommendation.id} onStart={() => startRecommendation(recommendation)} />
            ))}
          </ul>
        </div>
      )}
      {described && recommendations.length === 0 && !systemsLoading && (
        <p role="status" className="mt-3 text-[13px] leading-[18px] text-ink-secondary">{t("clarity.recommend.noMatch")}</p>
      )}

      <h3 className="mt-5 text-[13px] font-medium leading-[18px] text-ink-secondary">{t("clarity.outcomes.title")}</h3>
      <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">{t("clarity.outcomes.subtitle")}</p>
      <ul className="mt-2 flex flex-col gap-2">
        {OUTCOME_TEMPLATES.map((template) => (
          <OutcomeRow key={template.id} template={template}
            busy={systemBusyId === template.targetId} onStart={() => startTemplate(template)} />
        ))}
      </ul>
      {useError && <p role="alert" className="mt-3 text-[13px] leading-[18px] text-danger">{useError}</p>}

      {addingBotId && createPortal(
        <NewBotDialog readyBotId={addingBotId} onClose={closeDialog} onCreated={(bot) => onBotCreated(bot)} />,
        document.body,
      )}
    </section>
  );
}

function RecommendationRow({ recommendation, busy, onStart }: {
  recommendation: Recommendation;
  busy: boolean;
  onStart: () => void;
}) {
  const bot = recommendation.kind === "bot" ? readyBot(recommendation.id) : undefined;
  const kind = bot ? readyBotCopy(bot).title : t("clarity.recommend.team");
  return (
    <li className="flex items-center gap-3 rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
      {bot
        ? <SanRemesAvatar color={bot.look.color} bodyId={bot.look.mascotBody} size={32} animated={false} label={bot.name} />
        : <Users size={16} aria-hidden="true" className="shrink-0 text-ink-secondary" />}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-ink">{recommendation.name} · {kind}</p>
        <p className="truncate text-[12px] text-ink-tertiary">{recommendation.outcome}</p>
      </div>
      <button type="button" disabled={busy} onClick={onStart}
        className="ui-button ui-button-sm shrink-0 touch:min-h-10">
        {busy ? t("clarity.systems.using") : recommendation.kind === "bot" ? t("readyBots.add") : t("clarity.systems.use")}
      </button>
    </li>
  );
}

function OutcomeRow({ template, busy, onStart }: {
  template: OutcomeTemplate;
  busy: boolean;
  onStart: () => void;
}) {
  const bot = template.kind === "bot" ? readyBot(template.targetId) : undefined;
  return (
    <li className="flex items-center gap-3 rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
      {bot
        ? <SanRemesAvatar color={bot.look.color} bodyId={bot.look.mascotBody} size={32} animated={false} label={bot.name} />
        : <Users size={16} aria-hidden="true" className="shrink-0 text-ink-secondary" />}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-ink">{template.name}</p>
        <p className="truncate text-[12px] text-ink-tertiary">{template.outcome}</p>
      </div>
      <button type="button" disabled={busy} onClick={onStart}
        className="ui-button ui-button-sm shrink-0 touch:min-h-10">
        {busy ? t("clarity.systems.using") : t("clarity.create.start")}
      </button>
    </li>
  );
}
