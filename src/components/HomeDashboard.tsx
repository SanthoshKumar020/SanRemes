import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Check, ChevronRight, Building2, Hand, Inbox, LayoutTemplate, MessageSquarePlus, Monitor, PenLine, Plus, Users, X } from "lucide-react";
import { cn } from "@/lib/cn";
import type { ActivityEntry } from "@/lib/activity";
import { buildFeedItems, inboxRowToFeedInput, needsYouToFeedInput, type FeedNeedInput } from "@/lib/activity-feed";
import { firstWinState } from "@/lib/first-win";
import { focusComposer } from "@/lib/focus-composer";
import { t } from "@/lib/i18n";
import { relativeTime } from "@/lib/memory";
import { onOpenTeamLibrary } from "@/lib/open-team-library";
import { useShowThreads } from "@/lib/thread-preferences";
import { api, openBot, openThread, useStore, type Bot as StoreBot } from "@/state/store";
import { openInbox, useInboxSupport, useInboxView } from "@/state/inbox";
import { refreshNeedsYou, useTeamPeople } from "@/state/team-people";
import type { LocaleKey } from "@/locales";
import { attachThread, useSystems } from "@/lib/systems";
import { useSharedGoals } from "@/lib/clarity-goals";
import { requestTeamView } from "@/lib/team-view";
import { PrebuiltSystemsGallery } from "./PrebuiltSystemsGallery";
import { CalendarAgendaView } from "./CalendarAgendaView";
import { PromptQueueView } from "./PromptQueueView";
import { UltimateDashboard } from "./UltimateDashboard";
import { CompanySection } from "./company/CompanySection";
import { CompanyWizard } from "./company/CompanyWizard";
import { ActivityFeed } from "./ActivityFeed";
import { WaypointStrip } from "./WaypointStrip";
import { FirstWinCard, dismissFirstWin, firstWinDismissed } from "./FirstWinCard";
import { RecommenderSection } from "./RecommenderSection";
import { ResultsShelf } from "./ResultsShelf";
import { TeamLibraryPanel } from "./lazy-screens";
import { YourDaySection } from "./YourDaySection";

export interface RecentConversation {
  botId: string;
  threadId: string;
  title: string;
  detail: string;
  at: number;
}

export function recentConversations(bots: readonly StoreBot[], limit = 5): RecentConversation[] {
  const rows: RecentConversation[] = [];
  for (const bot of bots) {
    if (bot.hidden) continue;
    const lastMessage = bot.messages[bot.messages.length - 1];
    if (lastMessage) {
      rows.push({
        botId: bot.id,
        threadId: bot.threadId,
        title: bot.name,
        detail: (lastMessage.text ?? "").split("\n")[0] ?? "",
        at: lastMessage.at,
      });
    }
    for (const task of bot.tasks ?? []) {
      if (task.archivedAt !== undefined || task.threadId === bot.threadId) continue;
      rows.push({
        botId: bot.id,
        threadId: task.threadId,
        title: task.title,
        detail: bot.name,
        at: task.updatedAt ?? task.lastThreadOrderAt ?? task.createdAt ?? 0,
      });
    }
  }
  return rows.sort((a, b) => b.at - a.at).slice(0, limit);
}

export interface GuideSteps {
  bot: boolean;
  model: boolean;
  message: boolean;
  computer: boolean;
}

export function guideSteps(bots: readonly StoreBot[], instances: ReadonlyArray<{ snapshot: { state: string } }>, computerOpened = false): GuideSteps {
  return {
    bot: bots.some((bot) => !bot.hidden),
    model: instances.some((instance) => instance.snapshot.state === "available"),
    message: bots.some((bot) => bot.messages.some((message) => message.role === "user")),
    computer: computerOpened,
  };
}

const HOME_GUIDE_DISMISSED_KEY = "sanremes-home-guide-dismissed";
const HOME_GUIDE_COMPUTER_KEY = "sanremes-home-guide-computer-opened";

export function homeGuideDismissed(): boolean {
  try {
    return globalThis.localStorage?.getItem(HOME_GUIDE_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function dismissHomeGuide(): void {
  try {
    globalThis.localStorage?.setItem(HOME_GUIDE_DISMISSED_KEY, "1");
  } catch {
  }
}

export function homeGuideComputerOpened(): boolean {
  try {
    return globalThis.localStorage?.getItem(HOME_GUIDE_COMPUTER_KEY) === "1";
  } catch {
    return false;
  }
}

export function markHomeGuideComputerOpened(): void {
  try {
    globalThis.localStorage?.setItem(HOME_GUIDE_COMPUTER_KEY, "1");
  } catch {
  }
}

type GreetingKey = "home.greeting.morning" | "home.greeting.afternoon" | "home.greeting.evening";

function greetingKey(hour: number): GreetingKey {
  return hour < 12 ? "home.greeting.morning" : hour < 18 ? "home.greeting.afternoon" : "home.greeting.evening";
}

const BOT_STATUS: Record<NonNullable<StoreBot["activity"]> | "idle", { key: LocaleKey; dot: string; tone: string }> = {
  working: { key: "home.bots.working", dot: "bg-success", tone: "" },
  "waiting-on-you": { key: "home.bots.waiting", dot: "bg-warning", tone: "font-medium text-warning" },
  idle: { key: "home.bots.idle", dot: "bg-ink-tertiary", tone: "" },
  "no-signal": { key: "home.bots.noSignal", dot: "bg-warning", tone: "" },
  dead: { key: "home.bots.dead", dot: "bg-danger", tone: "font-medium text-danger" },
  "parked.computer": { key: "home.bots.parked", dot: "bg-ink-tertiary", tone: "" },
};

export { briefCompletedToday, type BriefDoneItem } from "@/lib/activity-feed";

const GOAL_STATUS_KEY: Record<string, LocaleKey> = {
  active: "clarity.goals.active",
  done: "clarity.goals.done",
  paused: "clarity.goals.paused",
};

type GuideChoice = "code" | "organise" | "create" | "team";

const GUIDE_CHOICES: Array<{ id: GuideChoice; key: LocaleKey }> = [
  { id: "code", key: "clarity.guide.code" },
  { id: "organise", key: "clarity.guide.organize" },
  { id: "create", key: "clarity.guide.create" },
  { id: "team", key: "clarity.guide.team" },
];

export function HomeDashboard() {
  const { state, dispatch } = useStore();
  const team = useTeamPeople();
  const inbox = useInboxView();
  const inboxSupport = useInboxSupport();
  const showThreads = useShowThreads();
  const { systems } = useSystems();
  const [guideDismissed, setGuideDismissed] = useState(homeGuideDismissed);
  const [firstWinHidden, setFirstWinHidden] = useState(firstWinDismissed);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryFocusBot, setLibraryFocusBot] = useState<string | null>(null);
  const [companyWizardOpen, setCompanyWizardOpen] = useState(false);
  const [companiesRefreshKey, setCompaniesRefreshKey] = useState(0);
  const [workspaceCompanyId, setWorkspaceCompanyId] = useState<string | null>(null);
  const [homeCompanyId, setHomeCompanyId] = useState<string | null>(null);
  const [homeFirstDepartmentId, setHomeFirstDepartmentId] = useState<string | null>(null);
  useEffect(() => onOpenTeamLibrary((botId) => { setLibraryFocusBot(botId); setLibraryOpen(true); }), []);
  const findBotRef = useRef<HTMLButtonElement | null>(null);
  const bots = useMemo(() => state.bots.filter((bot) => !bot.hidden), [state.bots]);
  const selected = bots.find((bot) => bot.id === state.selectedId) ?? bots[0] ?? null;
  const recent = useMemo(() => recentConversations(state.bots), [state.bots]);
  const { goals, loading: goalsLoading } = useSharedGoals(bots);
  const needs = team?.needsYou ?? [];
  const attention = needs[0] ?? null;
  const attentionRow = !attention ? (inbox?.rows.find((row) => row.tab === "needs-you") ?? null) : null;
  const hasUserMessage = state.bots.some((bot) => bot.messages.some((message) => message.role === "user"));
  const [adminEntries, setAdminEntries] = useState<ActivityEntry[]>([]);
  const [adminError, setAdminError] = useState<string | null>(null);
  const loadAdmin = useCallback(async () => {
    try {
      const body = await api("/api/admin-activity?limit=200") as { entries?: ActivityEntry[] };
      if (Array.isArray(body?.entries)) {
        setAdminEntries(body.entries);
        setAdminError(null);
      }
    } catch {
      setAdminError("load");
    }
  }, []);
  useEffect(() => {
    void loadAdmin();
  }, [loadAdmin]);

  const newChat = () => {
    if (selected && selected.yourAccess !== "view") dispatch({ type: "newTask", botId: selected.id });
    else dispatch({ type: "newBot" });
  };
  const openComputer = () => {
    if (!selected) return;
    markHomeGuideComputerOpened();
    dispatch({ type: "toggleComputer", open: true, botId: selected.id });
  };
  const steps = guideSteps(state.bots, state.instances, homeGuideComputerOpened());
  const stepsDone = [steps.bot, steps.model, steps.message, steps.computer].filter(Boolean).length;
  const openChatToWrite = () => {
    const bot = selected ?? bots[0] ?? null;
    if (!bot) {
      dispatch({ type: "newBot" });
      return;
    }
    openBot(dispatch, bot, showThreads);
    requestAnimationFrame(() => {
      focusComposer();
    });
  };
  type GuideStepKey = "bot" | "model" | "message" | "computer";
  const guideChecklist: Array<{ key: GuideStepKey; labelKey: LocaleKey; done: boolean; lockedKey?: LocaleKey; action: () => void }> = [
    { key: "bot", labelKey: "home.guide.createBot", done: steps.bot, action: () => dispatch({ type: "newBot" }) },
    { key: "model", labelKey: "home.guide.connectModel", done: steps.model, lockedKey: "home.guide.needBot", action: () => dispatch({ type: "toggleAppSettings", open: true, section: "engines" }) },
    { key: "message", labelKey: "home.guide.sendMessage", done: steps.message, lockedKey: "home.guide.needModel", action: openChatToWrite },
    { key: "computer", labelKey: "home.guide.openComputer", done: steps.computer, lockedKey: "home.guide.needMessage", action: openComputer },
  ];
  const dismissGuide = () => {
    dismissHomeGuide();
    setGuideDismissed(true);
  };
  const dismissWin = () => {
    dismissFirstWin();
    setFirstWinHidden(true);
  };
  const openRecent = (row: Pick<RecentConversation, "botId" | "threadId">) => {
    const bot = state.bots.find((candidate) => candidate.id === row.botId);
    if (!bot) return;
    if (row.threadId === bot.threadId) openBot(dispatch, bot, showThreads);
    else openThread(dispatch, { botId: bot.id, threadId: row.threadId }, state, showThreads);
  };
  const needsTitle = (item: NonNullable<typeof needs>[number]): string => {
    if (item.kind === "tool-request") return t("company.toolRequestTitle", { app: item.appLabel, company: item.companyName });
    const botName = state.bots.find((bot) => bot.id === ("botId" in item ? item.botId : item.botIds[0]!))?.name ?? t("needsYou.aBot");
    return item.kind === "message"
      ? t("needsYou.message", { name: item.from })
      : item.kind === "question"
        ? t("needsYou.asking", { bot: botName })
        : t("needsYou.fix", { bot: botName });
  };
  const openNeedsItem = (item: NonNullable<typeof needs>[number]) => {
    if (!item.threadId) {
      openInbox();
      return;
    }
    const botId = "botId" in item ? item.botId : item.botIds[0]!;
    openThread(dispatch, { botId, threadId: item.threadId }, state, showThreads);
    if (item.kind === "message") {
      const group = state.groups.find((one) => one.threadId === item.threadId || one.tasks?.some((task) => task.threadId === item.threadId));
      void (group
        ? api(`/api/groups/${group.id}/read`, { method: "POST", body: JSON.stringify({ threadId: item.threadId }) })
        : api(`/api/bots/${botId}/read`, { method: "POST", body: JSON.stringify({ threadId: item.threadId }) }))
        .then(() => refreshNeedsYou())
        .catch(() => {});
    }
  };
  const openAttention = () => {
    if (attentionRow) {
      openInbox({ reading: attentionRow.id });
      return;
    }
    if (!attention) {
      openInbox();
      return;
    }
    openNeedsItem(attention);
  };
  const feedNeeds = useMemo<FeedNeedInput[]>(() => [
    ...needs.map((item) => needsYouToFeedInput(item, needsTitle(item), "text" in item ? item.text : undefined)),
    ...(inbox?.rows.filter((row) => row.tab === "needs-you").map((row) => inboxRowToFeedInput(row)) ?? []),
  ], [needs, inbox]);
  const firstWin = useMemo(() => firstWinState(state.bots, state.config?.onboarding), [state.bots, state.config?.onboarding]);
  const feedItems = useMemo(() => buildFeedItems({
    bots: state.bots,
    groups: state.groups,
    routines: state.routines,
    routineRuns: state.routineRuns,
    needs: feedNeeds,
    adminEntries,
    firstWin: firstWin.status === "ready" ? { templateId: firstWin.templateId, resultMessageId: firstWin.resultMessageId } : undefined,
  }), [state.bots, state.groups, state.routines, state.routineRuns, feedNeeds, adminEntries, firstWin]);

  const sendFirst = (bot: StoreBot, promptKey: LocaleKey) => {
    dispatch({ type: "send", botId: bot.id, text: t(promptKey), threadId: bot.threadId });
    openBot(dispatch, bot, showThreads);
  };
  const startChoice = (choice: GuideChoice) => {
    if (choice === "team") {
      requestTeamView("systems");
      dispatch({ type: "showTeam" });
      return;
    }
    const bot = selected;
    if (!bot) {
      dispatch({ type: "newBot" });
      return;
    }
    const promptKey: LocaleKey = choice === "code" ? "clarity.guide.codePrompt" : choice === "organise" ? "clarity.guide.organizePrompt" : "clarity.home.createPrompt";
    if (choice === "code") {
      const system = systems.find((candidate) => candidate.id === "system-code-review");
      if (system) {
        void attachThread(bot.threadId, system.id).catch(() => {}).then(() => sendFirst(bot, promptKey));
        return;
      }
    }
    sendFirst(bot, promptKey);
  };
  const seeAllTeams = () => {
    requestTeamView("systems");
    dispatch({ type: "showTeam" });
  };

  const attentionTitle = attention ? needsTitle(attention) : attentionRow?.text ?? "";
  const attentionText = attention && "text" in attention ? attention.text : "";
  const goalsDone = goals.filter((entry) => entry.goal.status === "done").length;

  return (
    <main className="min-w-0 flex-1 overflow-y-auto bg-app">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-8">
        <header>
          <h1 className="text-[20px] font-semibold leading-7 tracking-[-0.01em] text-ink">{t(greetingKey(new Date().getHours()))}</h1>
          <p className="mt-1 text-[15px] leading-[22px] text-ink-secondary">{t("clarity.home.tagline")}</p>
        </header>

        {(attention || attentionRow) && (
          <section data-home-section="attention" aria-label={t("home.attention.title")} className="rounded-xl border border-warning/40 bg-warning/5 p-4">
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-start">
              <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning">
                <Hand size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("home.attention.title")}</h2>
                <p className="mt-0.5 truncate text-[13px] leading-[18px] text-ink">{attentionTitle}</p>
                {attentionText && <p className="mt-0.5 truncate text-[13px] leading-[18px] text-ink-secondary">{attentionText}</p>}
              </div>
              <button type="button" className="ui-button ui-button-primary shrink-0 touch:min-h-10" onClick={openAttention}>
                {t(attentionRow || !attention?.threadId ? "home.attention.openInbox" : "home.attention.openConversation")}
              </button>
            </div>
          </section>
        )}

        <WaypointStrip />

        <UltimateDashboard />

        <CalendarAgendaView />

        <PromptQueueView />

        <section data-home-section="flagship" aria-label={t("company.startCompany")} className="rounded-xl border border-hairline bg-card p-5">
          <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("company.startCompany")}</h2>
          <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("home.flagship.body")}</p>
          <button type="button" className="ui-button ui-button-lg ui-button-primary mt-4 w-full touch:min-h-12" onClick={() => setCompanyWizardOpen(true)}>
            <Building2 size={16} aria-hidden="true" />
            {t("company.startCompany")}
          </button>
        </section>

        <RecommenderSection />

        <section data-home-section="actions" aria-label={t("home.moreActions")}>
          <p aria-hidden="true" className="mb-1.5 text-[12px] font-medium leading-4 text-ink-tertiary">{t("home.moreActions")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="ui-button ui-button-sm ui-button-pill touch:min-h-10" onClick={newChat}>
              <MessageSquarePlus size={16} aria-hidden="true" />
              {t("home.newChat")}
            </button>
            <button type="button" ref={findBotRef} className="ui-button ui-button-sm ui-button-pill touch:min-h-10" onClick={() => setLibraryOpen(true)}>
              <LayoutTemplate size={16} aria-hidden="true" />
              {t("home.findBot")}
            </button>
            <button type="button" className="ui-button ui-button-sm ui-button-pill touch:min-h-10" onClick={seeAllTeams}>
              <Users size={16} aria-hidden="true" />
              {t("clarity.home.installTeam")}
            </button>
            <button type="button" className="ui-button ui-button-sm ui-button-pill touch:min-h-10" onClick={() => startChoice("create")}>
              <PenLine size={16} aria-hidden="true" />
              {t("clarity.home.createSomething")}
            </button>
            <button type="button" className="ui-button ui-button-sm ui-button-pill touch:min-h-10" onClick={() => dispatch({ type: "newBot" })}>
              <Plus size={16} aria-hidden="true" />
              {t("home.createBot")}
            </button>
            <button type="button" className="ui-button ui-button-sm ui-button-pill touch:min-h-10" disabled={!selected} title={!selected ? t("home.openComputer.noBot") : undefined}
              onClick={openComputer}>
              <Monitor size={16} aria-hidden="true" />
              {t("home.openComputer")}
            </button>
            {inboxSupport !== "no" && (
              <button type="button" className="ui-button ui-button-sm ui-button-pill touch:min-h-10" onClick={() => openInbox()}>
                <Inbox size={16} aria-hidden="true" />
                {t("home.checkApprovals")}
              </button>
            )}
          </div>
        </section>

        <section data-home-section="what-happened" aria-label={t("feed.title")}>
          <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("feed.title")}</h2>
          <div className="mt-2">
            <ActivityFeed items={feedItems} adminError={adminError} onRefreshAdmin={() => void loadAdmin()}>
              <ResultsShelf />
            </ActivityFeed>
          </div>
        </section>

        <YourDaySection />

        <section data-home-section="recent" aria-label={t("home.recent.title")}>
          <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("home.recent.title")}</h2>
          {recent.length === 0 ? (
            <div className="mt-3 flex flex-col items-start gap-3">
              <p className="text-[13px] leading-[18px] text-ink-secondary">{t("home.recent.empty")}</p>
              <button type="button" className="ui-button touch:min-h-10" onClick={newChat}>{t("home.newChat")}</button>
            </div>
          ) : (
            <ul className="mt-2 flex flex-col">
              {recent.map((row) => (
                <li key={`${row.botId}:${row.threadId}`}>
                  <button type="button" onClick={() => openRecent(row)}
                    className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-ink/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium leading-[18px] text-ink">{row.title}</span>
                      <span className="block truncate text-[12px] leading-4 text-ink-secondary">
                        {row.detail}{row.at > 0 ? ` · ${relativeTime(row.at)}` : ""}
                      </span>
                    </span>
                    <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-ink-tertiary rtl:-scale-x-100" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section data-home-section="bots" aria-label={t("home.bots.title")}>
          <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("home.bots.title")}</h2>
          {bots.length === 0 ? (
            <div className="mt-3 flex flex-col items-start gap-3">
              <p className="text-[13px] leading-[18px] text-ink-secondary">{t("home.bots.empty")}</p>
              <button type="button" className="ui-button touch:min-h-10" onClick={() => dispatch({ type: "newBot" })}>{t("home.createBot")}</button>
            </div>
          ) : (
            <ul className="mt-2 flex flex-col">
              {bots.map((bot) => {
                const status = BOT_STATUS[bot.activity ?? "idle"];
                return (
                  <li key={bot.id}>
                    <button type="button" onClick={() => openBot(dispatch, bot, showThreads)}
                      className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-ink/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus touch:py-3">
                      <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", status.dot)} />
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-[18px] text-ink">{bot.name}</span>
                      <span className={cn("shrink-0 text-[12px] leading-4 text-ink-secondary", status.tone)}>{t(status.key)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section data-home-section="systems" aria-label={t("clarity.systems.title")}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("clarity.systems.title")}</h2>
            <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={seeAllTeams}>
              {t("clarity.home.seeAllTeams")}
            </button>
          </div>
          <div className="mt-3">
            <PrebuiltSystemsGallery limit={3} />
          </div>
        </section>

        <section data-home-section="goals" aria-label={t("clarity.goals.title")}>
          <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("clarity.goals.title")}</h2>
          {goalsLoading && goals.length === 0 ? (
            <p className="mt-3 text-[13px] leading-[18px] text-ink-secondary">{t("history.loading")}</p>
          ) : goals.length === 0 ? (
            <div className="mt-3 flex flex-col items-start gap-3">
              <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.goals.empty")}</p>
              <button type="button" className="ui-button touch:min-h-10" onClick={newChat}>{t("home.newChat")}</button>
            </div>
          ) : (
            <>
              <p className="mt-1 text-[12px] leading-4 text-ink-tertiary">{t("clarity.goals.progress", { done: goalsDone, total: goals.length })}</p>
              <ul className="mt-2 flex flex-col">
                {goals.map((entry) => {
                  const bot = state.bots.find((candidate) => candidate.id === entry.botId);
                  return (
                    <li key={entry.goal.id}>
                      <button type="button" onClick={() => bot && openBot(dispatch, bot, showThreads)}
                        className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-ink/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
                        <span className="min-w-0 flex-1">
                          <span dir="auto" className="block truncate text-[13px] font-medium leading-[18px] text-ink">{entry.goal.title}</span>
                          <span className="block truncate text-[12px] leading-4 text-ink-secondary">{entry.botName}</span>
                        </span>
                        <span className="shrink-0 text-[12px] leading-4 text-ink-secondary">{t(GOAL_STATUS_KEY[entry.goal.status]!)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        <CompanySection refreshKey={companiesRefreshKey} openWorkspaceCompanyId={workspaceCompanyId} openHomeCompanyId={homeCompanyId} openHomeFirstDepartmentId={homeFirstDepartmentId} />

        {state.config?.onboarding?.firstWin && !firstWinHidden ? (
          <FirstWinCard record={state.config.onboarding} onDismiss={dismissWin} />
        ) : (
          <>
            {!guideDismissed && !hasUserMessage && (
              <section data-home-section="guide" aria-label={t("clarity.guide.title")} className="rounded-xl border border-hairline bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("clarity.guide.title")}</h2>
              <button type="button" aria-label={t("home.guide.dismiss")} title={t("home.guide.dismiss")}
                onClick={dismissGuide}
                className="flex size-8 shrink-0 touch:size-10 items-center justify-center rounded-full text-ink-secondary hover:bg-ink/[0.06] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("home.guide.progress", { done: stepsDone, total: guideChecklist.length })}</p>
            <ol className="mt-3 flex flex-col gap-1">
              {guideChecklist.map((step, index) => {
                const unlocked = guideChecklist.slice(0, index).every((earlier) => earlier.done);
                const mark = step.done
                  ? <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success/15 text-success"><Check size={14} /></span>
                  : <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-raised text-[12px] font-medium text-ink-secondary">{index + 1}</span>;
                const lines = (
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] leading-[18px] text-ink">{t(step.labelKey)}</span>
                    {step.done
                      ? <span className="block text-[12px] leading-4 text-ink-tertiary">{t("home.guide.done")}</span>
                      : !unlocked && step.lockedKey
                        ? <span className="block text-[12px] leading-4 text-ink-tertiary">{t(step.lockedKey)}</span>
                        : null}
                  </span>
                );
                return (
                  <li key={step.key}>
                    {step.done ? (
                      <div data-guide-step={step.key} className="flex items-start gap-3 py-1">{mark}{lines}</div>
                    ) : unlocked ? (
                      <button type="button" data-guide-step={step.key} onClick={step.action}
                        className="flex w-full items-start gap-3 rounded-lg py-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
                        {mark}{lines}
                        <ChevronRight size={14} aria-hidden="true" className="mt-1 shrink-0 text-ink-tertiary rtl:-scale-x-100" />
                      </button>
                    ) : (
                      <button type="button" data-guide-step={step.key} disabled
                        className="flex w-full items-start gap-3 rounded-lg py-1 text-left">
                        {mark}{lines}
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
            <ul className="mt-3 flex flex-col gap-2 border-t border-hairline pt-3">
              {GUIDE_CHOICES.map((choice) => (
                <li key={choice.id}>
                  <button type="button" onClick={() => startChoice(choice.id)}
                    className="flex w-full items-center gap-1 rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
                    <span className="text-[13px] leading-[18px] text-ink">{t(choice.key)}</span>
                    <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-ink-tertiary rtl:-scale-x-100" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {hasUserMessage && !guideDismissed && (
          <section data-home-section="guide-ready" aria-label={t("home.guide.ready")} className="rounded-xl border border-hairline bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("home.guide.ready")}</h2>
              <button type="button" aria-label={t("home.guide.dismiss")} title={t("home.guide.dismiss")}
                onClick={dismissGuide}
                className="flex size-8 shrink-0 touch:size-10 items-center justify-center rounded-full text-ink-secondary hover:bg-ink/[0.06] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("home.guide.readyBody")}</p>
          </section>
            )}
          </>
        )}
      </div>
      {libraryOpen && <TeamLibraryPanel returnFocusRef={findBotRef} focusBotId={libraryFocusBot} onClose={() => setLibraryOpen(false)} onImported={() => setLibraryOpen(false)} />}
      {companyWizardOpen && <CompanyWizard onClose={() => setCompanyWizardOpen(false)} onStarted={() => setCompaniesRefreshKey((key) => key + 1)}
        onOpenWorkspace={(created) => { setWorkspaceCompanyId(created.id); setCompaniesRefreshKey((key) => key + 1); setCompanyWizardOpen(false); }}
        onOpenCompanyHome={(created, firstDepartmentId) => { setHomeCompanyId(created.id); setHomeFirstDepartmentId(firstDepartmentId ?? null); setCompaniesRefreshKey((key) => key + 1); setCompanyWizardOpen(false); }} />}
    </main>
  );
}
