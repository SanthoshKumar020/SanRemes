import { useCallback, useEffect, useMemo, useState } from "react";
import { ListChecks, Play, RotateCcw } from "lucide-react";
import { t } from "@/lib/i18n";
import { createPromptCard, drainCard, loadQueue, requeueCard, resolveTarget, saveQueue, PROMPT_TARGET_MODES, type PromptCard, type PromptTargetMode, type QueueBot } from "@/lib/prompt-queue";
import { Select } from "./Select";
import { openThread, useStore } from "@/state/store";
import { useShowThreads } from "@/lib/thread-preferences";

/** A kanban-style prompt queue for the desktop. Cards wait here until Play
 * drains one at a time into its target: a new session, an existing
 * session, a project, or a profile's session. Nothing is sent on add or
 * on load — only Play sends. A drained card records where it went. */
export function PromptQueueView() {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const [cards, setCards] = useState<PromptCard[]>(() => loadQueue(localStorage));
  const [prompt, setPrompt] = useState("");
  const [botId, setBotId] = useState("");
  const [mode, setMode] = useState<PromptTargetMode>("new-session");
  const [threadId, setThreadId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [profileId, setProfileId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const bots: QueueBot[] = useMemo(
    () =>
      (state.bots ?? []).map((bot) => ({
        id: bot.id,
        name: bot.name,
        threadId: bot.threadId,
        tasks: (bot.tasks ?? []).map((task) => ({ threadId: task.threadId, title: task.title, projectId: task.projectId })),
        projects: (bot.projects ?? []).map((project) => ({ id: project.id, name: project.name })),
      })),
    [state.bots],
  );

  useEffect(() => {
    saveQueue(localStorage, cards);
  }, [cards]);

  useEffect(() => {
    if (bots.length > 0 && !bots.some((bot) => bot.id === botId)) setBotId(bots[0]!.id);
  }, [bots, botId]);

  const selectedBot = bots.find((bot) => bot.id === botId) ?? null;
  const allSessions = bots.flatMap((bot) => bot.tasks.map((task) => ({ ...task, botId: bot.id, botName: bot.name })));

  const addCard = useCallback(() => {
    const card = createPromptCard({ prompt, botId, mode, threadId: threadId || null, projectId: projectId || null, profileId: profileId || null });
    if (!card) {
      setError(t("promptQueue.addError"));
      return;
    }
    setCards((current) => [...current, card]);
    setPrompt("");
    setThreadId("");
    setProjectId("");
    setProfileId("");
    setError(null);
  }, [prompt, botId, mode, threadId, projectId, profileId]);

  const play = useCallback((card: PromptCard) => {
    const resolved = resolveTarget(card, bots);
    if (!resolved.ok) {
      setError(resolved.error);
      return;
    }
    if (resolved.threadId) {
      openThread(dispatch, { botId: resolved.botId, threadId: resolved.threadId }, state, showThreads);
      dispatch({ type: "send", botId: resolved.botId, text: card.prompt, threadId: resolved.threadId });
    } else {
      dispatch({ type: "newTask", botId: resolved.botId, ...(resolved.projectId ? { projectId: resolved.projectId } : {}) });
      dispatch({ type: "send", botId: resolved.botId, text: card.prompt });
    }
    setCards((current) => current.map((one) => (one.id === card.id ? drainCard(one, resolved.label) : one)));
    setError(null);
  }, [bots, dispatch, state, showThreads]);

  const queued = cards.filter((card) => card.status === "queued");
  const drained = cards.filter((card) => card.status === "drained");

  return (
    <section aria-label={t("promptQueue.title")} data-testid="prompt-queue" className="rounded-xl border border-hairline/60 bg-card px-3.5 py-3">
      <div className="flex items-center gap-2">
        <ListChecks size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
        <h2 className="text-[13px] font-medium leading-[18px] text-ink">{t("promptQueue.title")}</h2>
        <span className="text-[12px] leading-4 text-ink-secondary">{t("promptQueue.subtitle")}</span>
      </div>
      <div className="mt-2 flex flex-col gap-2">
        <label className="text-[12px] font-medium leading-4 text-ink-secondary" htmlFor="prompt-queue-prompt">
          {t("promptQueue.promptLabel")}
        </label>
        <textarea
          id="prompt-queue-prompt"
          dir="auto"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          rows={2}
          className="rounded-lg border border-hairline/40 bg-inset px-2.5 py-2 text-[13px] leading-[18px] text-ink"
          placeholder={t("promptQueue.promptPlaceholder")}
        />
        <div className="flex flex-wrap gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-medium leading-4 text-ink-secondary">
            {t("promptQueue.botLabel")}
            <Select aria-label={t("promptQueue.botLabel")} value={botId} onChange={(event) => setBotId(event.target.value)}>
              {bots.map((bot) => (
                <option key={bot.id} value={bot.id}>{bot.name}</option>
              ))}
            </Select>
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-medium leading-4 text-ink-secondary">
            {t("promptQueue.targetLabel")}
            <Select aria-label={t("promptQueue.targetLabel")} value={mode} onChange={(event) => setMode(event.target.value as PromptTargetMode)}>
              {PROMPT_TARGET_MODES.map((target) => (
                <option key={target.mode} value={target.mode}>{t(`promptQueue.mode.${target.mode}`)}</option>
              ))}
            </Select>
          </label>
          {mode === "existing-session" && selectedBot && (
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-medium leading-4 text-ink-secondary">
              {t("promptQueue.sessionLabel")}
              <Select aria-label={t("promptQueue.sessionLabel")} value={threadId} onChange={(event) => setThreadId(event.target.value)}>
                <option value="">{t("promptQueue.chooseSession")}</option>
                {selectedBot.tasks.map((task) => (
                  <option key={task.threadId} value={task.threadId}>{task.title || t("promptQueue.untitledSession")}</option>
                ))}
              </Select>
            </label>
          )}
          {mode === "project" && selectedBot && (
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-medium leading-4 text-ink-secondary">
              {t("promptQueue.projectLabel")}
              <Select aria-label={t("promptQueue.projectLabel")} value={projectId} onChange={(event) => setProjectId(event.target.value)}>
                <option value="">{t("promptQueue.chooseProject")}</option>
                {selectedBot.projects.map((project) => (
                  <option key={project.id} value={project.id}>{project.name}</option>
                ))}
              </Select>
            </label>
          )}
          {mode === "profile-session" && (
            <>
              <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-medium leading-4 text-ink-secondary">
                {t("promptQueue.profileLabel")}
                <input
                  aria-label={t("promptQueue.profileLabel")}
                  value={profileId}
                  onChange={(event) => setProfileId(event.target.value)}
                  className="rounded-lg border border-hairline/40 bg-inset px-2.5 py-2 text-[13px] leading-[18px] text-ink"
                  placeholder={t("promptQueue.profilePlaceholder")}
                />
              </label>
              <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-medium leading-4 text-ink-secondary">
                {t("promptQueue.sessionLabel")}
                <Select aria-label={t("promptQueue.sessionLabel")} value={threadId} onChange={(event) => setThreadId(event.target.value)}>
                  <option value="">{t("promptQueue.chooseSession")}</option>
                  {allSessions.map((session) => (
                    <option key={session.threadId} value={session.threadId}>{`${session.botName} · ${session.title || t("promptQueue.untitledSession")}`}</option>
                  ))}
                </Select>
              </label>
            </>
          )}
        </div>
        <div>
          <button type="button" onClick={addCard} disabled={!prompt.trim() || bots.length === 0} className="ui-button ui-button-sm ui-button-primary">
            {t("promptQueue.add")}
          </button>
        </div>
        {error && (
          <p role="alert" className="text-[12px] leading-4 text-danger">{error}</p>
        )}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <h3 className="text-[12px] font-medium leading-4 text-ink-tertiary">{t("promptQueue.queued", { count: queued.length })}</h3>
          {queued.length === 0 ? (
            <p className="mt-1 text-[12px] leading-4 text-ink-secondary">{t("promptQueue.emptyQueued")}</p>
          ) : (
            <ul className="mt-1.5 flex flex-col gap-1.5">
              {queued.map((card) => {
                const resolved = resolveTarget(card, bots);
                return (
                  <li key={card.id} className="flex min-w-0 items-start gap-2 rounded-lg bg-raised px-2.5 py-2">
                    <span className="min-w-0 flex-1 text-[12px] leading-4">
                      <span className="block truncate font-medium text-ink">{card.prompt}</span>
                      <span className="block truncate text-ink-secondary">{resolved.ok ? resolved.label : resolved.error}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => play(card)}
                      disabled={!resolved.ok}
                      className="ui-button ui-button-sm shrink-0"
                      aria-label={t("promptQueue.play", { prompt: card.prompt })}
                    >
                      <Play size={14} aria-hidden="true" />
                      {t("promptQueue.playLabel")}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div>
          <h3 className="text-[12px] font-medium leading-4 text-ink-tertiary">{t("promptQueue.drained", { count: drained.length })}</h3>
          {drained.length === 0 ? (
            <p className="mt-1 text-[12px] leading-4 text-ink-secondary">{t("promptQueue.emptyDrained")}</p>
          ) : (
            <ul className="mt-1.5 flex flex-col gap-1.5">
              {drained.map((card) => (
                <li key={card.id} className="flex min-w-0 items-start gap-2 rounded-lg bg-raised px-2.5 py-2">
                  <span className="min-w-0 flex-1 text-[12px] leading-4">
                    <span className="block truncate font-medium text-ink">{card.prompt}</span>
                    <span className="block truncate text-ink-secondary">{card.drainedTo ?? ""}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCards((current) => current.map((one) => (one.id === card.id ? requeueCard(one) : one)))}
                    className="ui-button ui-button-sm shrink-0"
                    aria-label={t("promptQueue.requeue", { prompt: card.prompt })}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    {t("promptQueue.requeueLabel")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
