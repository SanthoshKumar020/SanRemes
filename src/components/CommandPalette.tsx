import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Clapperboard, FileText, HardDrive, Home, Image as ImageIcon, Inbox, LayoutTemplate, Map, MessageSquare, Newspaper, Palette, PenTool, Plus, Repeat, Search, Settings, SunMoon, Table2, Users, UsersRound, Wallet } from "lucide-react";
import { BotAvatar, SanRemesAvatar } from "./Avatar";
import { openCreatePanel, type CreatePanelView } from "./CreatePanel";
import { api, openBot } from "@/state/store";
import { useInboxView } from "@/state/inbox";
import { useBotsApartFromTurns, useGroupsApartFromTurns, type BotApartFromTurns, type GroupApartFromTurns } from "@/state/apart-from-turns";
import { useStoreRef } from "@/state/store-ref";
import { useActiveLocale } from "@/lib/use-active-locale";
import { rankByName } from "@/lib/palette-rank";
import { useSettingsContext } from "./settings/settings-context";
import { useShowThreads } from "@/lib/thread-preferences";
import { cn } from "@/lib/cn";
import type { SearchHit } from "@/lib/search-hit";
import { landOnSearchHit } from "@/lib/focus-message";
import { imeComposing } from "@/lib/send-key";
import { readColorScheme } from "@/lib/color-scheme";
import { applySkinChoice, THEME_SKINS } from "@/lib/skins";
import { suggestBots } from "@/lib/bot-suggest";
import { readyBotBestFor, type ReadyBot } from "@/lib/ready-bots";
import { openTeamLibrary } from "@/lib/open-team-library";
import { pageById, searchSettings, type SearchHit as SettingsSearchHit } from "@/components/settings/settings-index";
import { hitLabel, pageLabel } from "@/components/settings/SettingsNav";
import { shelfEntries, type ShelfEntry } from "@/lib/results-shelf";
import { openShelfEntry } from "./ResultsShelf";

type PaletteEntry =
  | { kind: "bot"; bot: BotApartFromTurns }
  | { kind: "room"; group: GroupApartFromTurns }
  | { kind: "catalog"; bot: ReadyBot }
  | { kind: "setting"; hit: SettingsSearchHit }
  | { kind: "result"; entry: ShelfEntry }
  | { kind: "theme" }
  | { kind: "create"; view: CreatePanelView; createKind?: CreateKind; labelKey: string; icon: typeof Plus }
  | { kind: "go"; action: GoToAction }
  | { kind: "message"; hit: SearchHit };

type CreateKind = "image" | "video" | "document" | "spreadsheet" | "whiteboard";

/** The Create panel's entries: the panel itself, its five creation types, Craft Studio,
 * the template library and the Creative Suite. */
const CREATE_COMMANDS: ReadonlyArray<{ view: CreatePanelView; createKind?: CreateKind; labelKey: LocaleKey; icon: typeof Plus; keywords: string }> = [
  { view: "create", labelKey: "clarity.palette.create", icon: Plus, keywords: "create make new" },
  { view: "create", createKind: "image", labelKey: "clarity.create.image", icon: ImageIcon, keywords: "create image picture photo generate" },
  { view: "create", createKind: "video", labelKey: "clarity.create.video", icon: Clapperboard, keywords: "create video film clip motion" },
  { view: "create", createKind: "document", labelKey: "clarity.create.document", icon: FileText, keywords: "create document doc write" },
  { view: "create", createKind: "spreadsheet", labelKey: "clarity.create.spreadsheet", icon: Table2, keywords: "create spreadsheet sheet table" },
  { view: "create", createKind: "whiteboard", labelKey: "clarity.create.whiteboard", icon: PenTool, keywords: "create whiteboard board notes" },
  { view: "craft", labelKey: "clarity.palette.craft", icon: Palette, keywords: "craft studio consistency timeline edit keyframes" },
  { view: "templates", labelKey: "clarity.palette.templates", icon: LayoutTemplate, keywords: "template templates presentation deck design report" },
  { view: "suite", labelKey: "clarity.palette.suite", icon: HardDrive, keywords: "creative suite offline local" },
];

type GoToAction = "home" | "chats" | "brief" | "team" | "team-map" | "needs-you" | "craft" | "routines" | "workflows" | "spending" | "settings" | "new-bot";

/** The main places, including the clarity surfaces that live on Home and in Settings: the daily brief is Home's
 * "What happened" section, saved workflows sit in Settings → Computers → Automation, and spending is Settings → AI models. */
const GO_TO_COMMANDS: ReadonlyArray<{ action: GoToAction; labelKey: LocaleKey; icon: typeof Plus; keywords: string }> = [
  { action: "home", labelKey: "palette.goHome", icon: Home, keywords: "home dashboard start" },
  { action: "chats", labelKey: "palette.goChats", icon: MessageSquare, keywords: "chats conversations threads messages" },
  { action: "brief", labelKey: "palette.goBrief", icon: Newspaper, keywords: "daily brief today did needs" },
  { action: "team", labelKey: "palette.goTeam", icon: UsersRound, keywords: "team bots" },
  { action: "team-map", labelKey: "palette.goTeamMap", icon: Map, keywords: "team map canvas departments" },
  { action: "needs-you", labelKey: "palette.goNeedsYou", icon: Inbox, keywords: "needs you approvals inbox attention" },
  { action: "craft", labelKey: "palette.goCraft", icon: Palette, keywords: "craft studio make images film" },
  { action: "routines", labelKey: "palette.goRoutines", icon: CalendarClock, keywords: "routines schedule calendar" },
  { action: "workflows", labelKey: "palette.goWorkflows", icon: Repeat, keywords: "workflows saved steps repeat automation" },
  { action: "spending", labelKey: "palette.goSpending", icon: Wallet, keywords: "spending cost usage tokens money" },
  { action: "settings", labelKey: "palette.goSettings", icon: Settings, keywords: "settings preferences" },
  { action: "new-bot", labelKey: "palette.createBot", icon: Plus, keywords: "create bot new bot" },
];

/** No query: the everyday four, so the palette stays calm. A query shows the entries it matches. */
const GO_TO_CALM: readonly GoToAction[] = ["home", "brief", "routines", "workflows"];

const OPEN_EVENT = "sanremes:open-command-palette";

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export const CommandPalette = memo(function CommandPalette({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  const store = useStoreRef(), dispatch = store.dispatch, allBots = useBotsApartFromTurns(), groups = useGroupsApartFromTurns();
  const inboxView = useInboxView();
  const settingsCtx = useSettingsContext();
  const hasAttention = (inboxView?.rows ?? []).some((row) => row.tab === "needs-you" && row.unread);
  const calmActions: readonly GoToAction[] = hasAttention ? ["needs-you", ...GO_TO_CALM] : GO_TO_CALM;
  useActiveLocale();
  const showThreads = useShowThreads();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [messageHits, setMessageHits] = useState<SearchHit[]>([]);
  const [cursor, setCursor] = useState(0);
  const selectedRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setMessageHits([]);
    setCursor(0);
  }, [open]);

  useEffect(() => {
    onOpenChange?.(open);
  }, [onOpenChange, open]);

  const q = query.trim().toLowerCase();
  const catalogHits = useMemo(() => (q ? suggestBots(q, 5).map((suggestion) => suggestion.bot) : []), [q]);
  const settingsHits = useMemo(
    () => (q ? searchSettings(q, settingsCtx, (entry) => hitLabel({ entry, elsewhere: false, score: 0 }),
      (page) => pageLabel(page)).filter((hit) => !hit.elsewhere).slice(0, 5) : []),
    [q, settingsCtx],
  );
  const resultHits = useMemo(() => {
    if (!q) return [];
    const state = store.state();
    return shelfEntries(state.bots, state.groups)
      .filter((entry) => `${entry.title} ${entry.detail}`.toLowerCase().includes(q))
      .slice(0, 4);
  }, [q, store]);

  useEffect(() => {
    if (!open || !q) {
      setMessageHits([]);
      return;
    }
    setMessageHits([]);
    let alive = true;
    const timer = setTimeout(() => {
      api(`/api/search?q=${encodeURIComponent(q)}&limit=12`)
        .then((result: { hits?: SearchHit[] }) => alive && setMessageHits(result.hits ?? []))
        .catch(() => alive && setMessageHits([]));
    }, 150);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open, q]);

  useEffect(() => setCursor(0), [q]);

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [cursor, messageHits]);

  if (!open) return null;

  const bots = rankByName(allBots.filter((b) => !b.hidden), q);
  const rooms = rankByName(groups, q);
  const themeCommand = t("palette.toggleTheme").toLowerCase().includes(q);
  // No query: only the panel itself, so the palette stays calm. A query shows the entries it matches.
  const createCommands = q
    ? CREATE_COMMANDS.filter((command) => t(command.labelKey).toLowerCase().includes(q) || command.keywords.includes(q))
    : CREATE_COMMANDS.slice(0, 1);
  const goToCommands = q
    ? GO_TO_COMMANDS.filter((command) => t(command.labelKey).toLowerCase().includes(q) || command.keywords.includes(q))
    : calmActions.map((action) => GO_TO_COMMANDS.find((command) => command.action === action)!);
  const entries: PaletteEntry[] = [
    ...bots.map((bot): PaletteEntry => ({ kind: "bot", bot })),
    ...rooms.map((group): PaletteEntry => ({ kind: "room", group })),
    ...createCommands.map((command): PaletteEntry => ({ kind: "create", view: command.view, createKind: command.createKind, labelKey: command.labelKey, icon: command.icon })),
    ...goToCommands.map((command): PaletteEntry => ({ kind: "go", action: command.action })),
    ...(themeCommand ? [{ kind: "theme" } as const] : []),
    ...catalogHits.map((bot): PaletteEntry => ({ kind: "catalog", bot })),
    ...settingsHits.map((hit): PaletteEntry => ({ kind: "setting", hit })),
    ...resultHits.map((entry): PaletteEntry => ({ kind: "result", entry })),
    ...(q ? messageHits.map((hit): PaletteEntry => ({ kind: "message", hit })) : []),
  ];
  const selected = entries.length ? Math.min(cursor, entries.length - 1) : 0;

  const activate = async (entry: PaletteEntry) => {
    if (entry.kind === "catalog") {
      openTeamLibrary(entry.bot.id);
    } else if (entry.kind === "setting") {
      dispatch({ type: "toggleAppSettings", open: true, section: entry.hit.entry.page });
    } else if (entry.kind === "result") {
      openShelfEntry(entry.entry, store.state(), dispatch, showThreads);
    } else if (entry.kind === "create") {
      openCreatePanel({ view: entry.view, kind: entry.createKind });
    } else if (entry.kind === "go") {
      switch (entry.action) {
        case "home":
        case "brief": dispatch({ type: "showHome" }); break;
        case "chats": dispatch({ type: "showChat" }); break;
        case "team": dispatch({ type: "showTeam" }); break;
        case "team-map": dispatch({ type: "showTeamMap" }); break;
        case "needs-you": dispatch({ type: "showNeedsYou" }); break;
        case "craft": dispatch({ type: "showCraft" }); break;
        case "routines": dispatch({ type: "showRoutines", view: "list" }); break;
        case "workflows": dispatch({ type: "toggleAppSettings", open: true, section: "computers" }); break;
        case "spending": dispatch({ type: "toggleAppSettings", open: true, section: "ai-models" }); break;
        case "settings": dispatch({ type: "toggleAppSettings", open: true, section: "general" }); break;
        case "new-bot": dispatch({ type: "newBot" }); break;
      }
    } else if (entry.kind === "message") {
      const hit = entry.hit;
      try {
        await landOnSearchHit(hit, store.state(), dispatch, showThreads);
      } catch (error) {
        dispatch({ type: "error", message: error instanceof Error ? error.message : String(error) });
      }
    } else if (entry.kind === "theme") {
      applySkinChoice(readColorScheme() === "dark" ? THEME_SKINS.light : THEME_SKINS.dark);
    } else if (entry.kind === "bot") {
      const bot = store.state().bots.find((candidate) => candidate.id === entry.bot.id);
      if (bot) openBot(dispatch, bot, showThreads);
    } else {
      dispatch({ type: "select", id: entry.group.id });
    }
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (imeComposing(e.nativeEvent)) { e.stopPropagation(); return; }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor(entries.length ? (selected + 1) % entries.length : 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor(entries.length ? (selected - 1 + entries.length) % entries.length : 0);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const entry = entries[selected];
      if (entry) void activate(entry);
    }
  };

  const roomOffset = bots.length;
  const createOffset = bots.length + rooms.length;
  const goToOffset = createOffset + createCommands.length;
  const themeOffset = goToOffset + goToCommands.length;
  const catalogOffset = themeOffset + (themeCommand ? 1 : 0);
  const settingsOffset = catalogOffset + catalogHits.length;
  const resultsOffset = settingsOffset + settingsHits.length;
  const messageOffset = resultsOffset + resultHits.length;

  const row = (key: string, index: number, onPick: () => void, children: React.ReactNode, twoLine = false) => (
    <button
      key={key}
      ref={index === selected ? selectedRef : undefined}
      onClick={onPick}
      // mousemove, not mouseenter: rows shifting under a resting pointer must not steal the keyboard selection.
      onMouseMove={() => setCursor(index)}
      className={cn(
        "flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-left",
        twoLine && "flex-col items-stretch gap-0.5",
        index === selected ? "bg-menu-active" : "hover:bg-menu-hover",
      )}
    >
      {children}
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-6 pt-[14vh] [:root[data-skin=daylight]_&]:bg-black/[0.18]"
      onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
      onKeyDown={onKeyDown}
    >
      <div
        role="dialog" data-look="dialog"
        aria-modal="true"
        aria-label={t("palette.label")}
        className="popover-surface flex max-h-[min(480px,70vh)] w-full max-w-[560px] flex-col overflow-hidden rounded-[var(--radius-menu)] border border-hairline/50 bg-menu shadow-2xl shadow-black/60"
      >
        <div className="flex items-center gap-3 border-b border-hairline/40 px-4 py-3">
          <Search size={16} className="shrink-0 text-ink-secondary" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t("commandPalette.searchLabel")}
            placeholder={t("commandPalette.searchPlaceholder")}
            className="w-full bg-transparent text-[14px] text-ink placeholder:text-ink-secondary focus:outline-none"
          />
          <kbd className="shrink-0 rounded-md border border-hairline/40 px-1.5 py-0.5 text-[11px] text-ink-secondary">
            esc
          </kbd>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {entries.length === 0 && (
            <div className="px-3 py-6 text-center text-[13px] text-ink-secondary">
              {q ? t("sidebar.noMatch", { query }) : t("palette.empty")}
            </div>
          )}
          {bots.length > 0 && (
            <div className="px-3 pb-1 pt-1.5 text-[12px] font-medium text-ink-tertiary">
              {t("palette.bots")}
            </div>
          )}
          {bots.map((bot, i) =>
            row(
              `bot:${bot.id}`,
              i,
              () => void activate({ kind: "bot", bot }),
              <>
                <BotAvatar bot={bot} state="happy" size={22} animated={false} />
                <span className="truncate text-[14px] text-ink">{bot.name}</span>
                {bot.title && (
                  <span className="min-w-0 truncate text-[13px] text-ink-secondary">{bot.title}</span>
                )}
              </>,
            ),
          )}
          {rooms.length > 0 && (
            <div className="px-3 pb-1 pt-2 text-[12px] font-medium text-ink-tertiary">
              {t("palette.groups")}
            </div>
          )}
          {rooms.map((group, i) =>
            row(
              `room:${group.id}`,
              roomOffset + i,
              () => void activate({ kind: "room", group }),
              <>
                <Users size={16} className="mx-[3px] shrink-0 text-ink-secondary" />
                <span className="truncate text-[14px] text-ink">{group.name}</span>
              </>,
            ),
          )}
          {createCommands.length > 0 && (
            <div className="px-3 pb-1 pt-2 text-[12px] font-medium text-ink-tertiary">
              {t("clarity.palette.section")}
            </div>
          )}
          {createCommands.map((command, i) => {
            const Icon = command.icon;
            return row(
              `create:${command.view}:${command.createKind ?? ""}`,
              createOffset + i,
              () => void activate({ kind: "create", view: command.view, createKind: command.createKind, labelKey: command.labelKey, icon: command.icon }),
              <>
                <Icon size={16} className="mx-[3px] shrink-0 text-ink-secondary" />
                <span className="truncate text-[14px] text-ink">{t(command.labelKey)}</span>
              </>,
            );
          })}
          {goToCommands.length > 0 && (
            <div className="px-3 pb-1 pt-2 text-[12px] font-medium text-ink-tertiary">
              {t("palette.goTo")}
            </div>
          )}
          {goToCommands.map((command, i) => {
            const Icon = command.icon;
            return row(
              `go:${command.action}`,
              goToOffset + i,
              () => void activate({ kind: "go", action: command.action }),
              <>
                <Icon size={16} className="mx-[3px] shrink-0 text-ink-secondary" />
                <span className="truncate text-[14px] text-ink">{t(command.labelKey)}</span>
              </>,
            );
          })}
          {themeCommand && (
            <div className="px-3 pb-1 pt-2 text-[12px] font-medium text-ink-tertiary">
              {t("palette.commands")}
            </div>
          )}
          {themeCommand &&
            row(
              "command:theme",
              themeOffset,
              () => void activate({ kind: "theme" }),
              <>
                <SunMoon size={16} className="mx-[3px] shrink-0 text-ink-secondary" />
                <span className="truncate text-[14px] text-ink">{t("palette.toggleTheme")}</span>
              </>,
            )}
          {catalogHits.length > 0 && (
            <div className="px-3 pb-1 pt-2 text-[12px] font-medium text-ink-tertiary">
              {t("palette.catalogBots")}
            </div>
          )}
          {catalogHits.map((bot, i) =>
            row(
              `catalog:${bot.id}`,
              catalogOffset + i,
              () => void activate({ kind: "catalog", bot }),
              <>
                <SanRemesAvatar color={bot.look.color} bodyId={bot.look.mascotBody} size={22} animated={false} label={bot.name} />
                <span className="truncate text-[14px] text-ink">{bot.name}</span>
                <span className="min-w-0 truncate text-[13px] text-ink-secondary">{readyBotBestFor(bot)}</span>
              </>,
            ),
          )}
          {settingsHits.length > 0 && (
            <div className="px-3 pb-1 pt-2 text-[12px] font-medium text-ink-tertiary">
              {t("palette.settings")}
            </div>
          )}
          {settingsHits.map((hit, i) => {
            const Icon = pageById(hit.entry.page).icon;
            return row(
              `setting:${hit.entry.id}`,
              settingsOffset + i,
              () => void activate({ kind: "setting", hit }),
              <>
                {Icon ? <Icon size={16} className="mx-[3px] shrink-0 text-ink-secondary" /> : <Settings size={16} className="mx-[3px] shrink-0 text-ink-secondary" />}
                <span className="truncate text-[14px] text-ink">{hitLabel(hit)}</span>
                <span className="min-w-0 truncate text-[13px] text-ink-secondary">{pageLabel(pageById(hit.entry.page))}</span>
              </>,
            );
          })}
          {resultHits.length > 0 && (
            <div className="px-3 pb-1 pt-2 text-[12px] font-medium text-ink-tertiary">
              {t("palette.results")}
            </div>
          )}
          {resultHits.map((entry, i) => {
            const Icon = entry.kind === "data" ? Table2 : entry.kind === "file" ? FileText : MessageSquare;
            return row(
              `result:${entry.id}`,
              resultsOffset + i,
              () => void activate({ kind: "result", entry }),
              <>
                <Icon size={16} className="mx-[3px] shrink-0 text-ink-secondary" />
                <span className="truncate text-[14px] text-ink">{entry.title}</span>
                <span className="min-w-0 truncate text-[13px] text-ink-secondary">{entry.detail}</span>
              </>,
            );
          })}
          {q && messageHits.length > 0 && (
            <div className="px-3 pb-1 pt-2 text-[12px] font-medium text-ink-tertiary">
              {t("palette.messages")}
            </div>
          )}
          {q &&
            messageHits.map((hit, i) => {
              const before = hit.snippet.slice(0, hit.matchStart);
              const match = hit.snippet.slice(hit.matchStart, hit.matchStart + hit.matchLength);
              const after = hit.snippet.slice(hit.matchStart + hit.matchLength);
              return row(
                `msg:${hit.threadId}:${hit.messageId}`,
                messageOffset + i,
                () => void activate({ kind: "message", hit }),
                <>
                  <span className="flex items-center gap-2 truncate text-[13px] font-medium text-ink">
                    <MessageSquare size={13} className="shrink-0 text-ink-secondary" />
                    {hit.name}
                    {hit.task ? <span className="font-normal text-ink-secondary"> · {hit.task}</span> : null}
                  </span>
                  <span className="line-clamp-2 text-[13px] text-ink-secondary">
                    {before}<mark className="rounded-sm bg-accent/25 px-0.5 text-ink">{match}</mark>{after}
                  </span>
                </>,
                true,
              );
            })}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-hairline/40 px-4 py-2 text-[12px] text-ink-secondary">
          <span>{t("palette.hintMove")}</span>
          <span>{t("palette.hintOpen")}</span>
          <span>{t("palette.hintClose")}</span>
        </div>
      </div>
    </div>
  );
});
