import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Clock, Plus, Search, Sparkles } from "lucide-react";
import { stoppedAtBotLimit } from "@/lib/bot-limit";
import { suggestBots } from "@/lib/bot-suggest";
import { SanRemesAvatar } from "./Avatar";
import { CapabilityBadges } from "./CapabilityBadges";
import { NewBotDialog } from "./lazy-screens";
import { READY_BOT_CATEGORIES, READY_BOT_DIVISIONS, readyBot, readyBotBestFor, readyBotCopy, readyBotDivision, type ReadyBot, type ReadyBotCategory, type ReadyBotDivision } from "@/lib/ready-bots";
import { filterCatalog } from "@/lib/catalog-search";
import { rankCatalog } from "@/lib/catalog-rank";
import { recentReadyBots, type RecentBot } from "@/lib/recent-bots";
import { configuredAppSlugs, readyBotBadges, type CapabilityBadge } from "@/lib/bot-capabilities";
import { relativeTime } from "@/lib/memory";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import { useStore, type Bot } from "@/state/store";

const APP_LABELS: Record<string, string> = {
  gmail: "Gmail", github: "GitHub", discord: "Discord", slack: "Slack", googlecalendar: "Google Calendar",
  notion: "Notion", linear: "Linear", figma: "Figma", gong: "Gong", hubspot: "HubSpot", postiz: "Postiz",
};
const APP_LABEL_MAP = new Map(Object.entries(APP_LABELS));

const CATEGORY_KEYS: Record<ReadyBotCategory, LocaleKey> = {
  everyday: "readyBots.category.everyday", work: "readyBots.category.work", writing: "readyBots.category.writing",
  design: "readyBots.category.design", sales: "readyBots.category.sales", personal: "readyBots.category.personal",
};

const DIVISION_KEYS: Record<ReadyBotDivision, LocaleKey> = {
  general: "readyBots.division.general", engineering: "readyBots.division.engineering", design: "readyBots.division.design",
  marketing: "readyBots.division.marketing", product: "readyBots.division.product", testing: "readyBots.division.testing",
  security: "readyBots.division.security", specialized: "readyBots.division.specialized",
  "game-development": "readyBots.division.game-development", gis: "readyBots.division.gis",
  "spatial-computing": "readyBots.division.spatial-computing", research: "readyBots.division.research",
  sales: "readyBots.division.sales", "project-management": "readyBots.division.project-management",
  "paid-media": "readyBots.division.paid-media", support: "readyBots.division.support",
  academic: "readyBots.division.academic", finance: "readyBots.division.finance", healthcare: "readyBots.division.healthcare",
};

const PAGE_SIZE = 24;

export function ReadyBotGallery({ search, focusBotId, onDialog, onAdded }: {
  search: string;
  /** A bot to land on: its filters clear so its card is on the first page, then it scrolls into view. */
  focusBotId?: string | null;
  /** The New bot dialog is open over Templates, so Templates must leave its keys alone. */
  onDialog: (open: boolean) => void;
  onAdded: (bot: Bot) => void;
}) {
  const [category, setCategory] = useState<ReadyBotCategory | null>(null);
  const [division, setDivision] = useState<ReadyBotDivision | null>(null);
  const [describe, setDescribe] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  useEffect(() => { setShown(PAGE_SIZE); }, [category, division, search]);
  const focus = focusBotId ?? null;
  const [landedBotId, setLandedBotId] = useState<string | null>(focus);
  if (focus !== landedBotId) {
    setLandedBotId(focus);
    if (focus) {
      setCategory(null);
      setDivision(null);
      setDescribe("");
    }
  }
  useEffect(() => {
    if (!focusBotId) return;
    const frame = window.requestAnimationFrame(() => {
      document.querySelector(`[data-ready-bot="${focusBotId}"]`)?.scrollIntoView({ block: "nearest" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusBotId, search]);
  const suggestions = useMemo(() => suggestBots(describe), [describe]);
  const described = describe.trim().length > 0;
  const { state, dispatch } = useStore();
  const [adding, setAdding] = useState<string | null>(null);
  const configuredApps = useMemo(() => configuredAppSlugs(state.config), [state.config]);
  const [recents] = useState<RecentBot[]>(() => recentReadyBots());
  const ranked = useMemo(
    () => rankCatalog({ configuredApps, recentIds: recents.map((entry) => entry.id) }),
    [configuredApps, recents],
  );
  const open = (id: string | null) => {
    if (id !== null && stoppedAtBotLimit(state)) return;
    // A paired device may not read the host's New bot defaults that the review is filled from.
    if (id !== null && window.ogb?.remoteClient?.active) { dispatch({ type: "newBot", onCreated: onAdded }); return; }
    setAdding(id); onDialog(id !== null);
  };
  const badgesFor = (bot: ReadyBot) => readyBotBadges(bot, { configuredApps, appLabels: APP_LABEL_MAP });
  const searched = useMemo(
    () => filterCatalog(search).filter((bot) => !category || bot.category === category),
    [category, search],
  );
  const divisionCounts = useMemo(() => {
    const counts = new Map<ReadyBotDivision, number>();
    for (const bot of searched) counts.set(readyBotDivision(bot), (counts.get(readyBotDivision(bot)) ?? 0) + 1);
    return counts;
  }, [searched]);
  const visible = searched.filter((bot) => !division || readyBotDivision(bot) === division);
  const page = visible.slice(0, shown);
  const unfiltered = !described && !category && !division && !search.trim();
  if (search.trim() && visible.length === 0 && !described) return null;
  return <section className="mb-8" aria-labelledby="ready-bots-title">
    <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
      <h3 id="ready-bots-title" className="text-[12px] font-medium text-ink-secondary">{t("readyBots.title")}</h3>
      <p className="text-[12px] text-ink-tertiary">{t("readyBots.subtitle")}</p>
    </div>
    <div className="mb-3 mt-2">
      <label htmlFor="ready-bots-describe" className="mb-1.5 block text-[12px] font-medium text-ink-secondary">{t("readyBots.describeLabel")}</label>
      <div className="flex h-9 w-full items-center gap-2.5 rounded-lg bg-inset px-3 sm:w-[380px]">
        <Search size={16} className="shrink-0 text-ink-secondary" aria-hidden="true" />
        <input id="ready-bots-describe" value={describe} onChange={(event) => setDescribe(event.target.value)}
          placeholder={t("readyBots.describePlaceholder")}
          className="min-w-0 flex-1 bg-transparent text-[13px] text-ink placeholder:text-ink-tertiary focus:outline-none" />
      </div>
    </div>
    {described && suggestions.length > 0 && <div className="mb-4">
      <h4 className="mb-2 text-[12px] font-medium text-ink-secondary">{t("readyBots.suggested")}</h4>
      <ul className="flex flex-col gap-2">
        {suggestions.map(({ bot, terms }) => { const copy = readyBotCopy(bot); return <li key={bot.id} className="flex items-center gap-3 rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
          <SanRemesAvatar color={bot.look.color} bodyId={bot.look.mascotBody} size={32} animated={false} label={bot.name} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-ink">{bot.name} · {copy.title}</p>
            <p className="truncate text-[12px] text-ink-tertiary">{t("readyBots.matchReason", { terms: terms.join(", ") })}</p>
            <p className="truncate text-[12px] text-ink-tertiary">{t("readyBots.bestFor", { text: readyBotBestFor(bot) })}</p>
            <CapabilityBadges badges={badgesFor(bot)} />
          </div>
          <AddButton bot={bot} title={copy.title} onClick={() => open(bot.id)} />
        </li>; })}
      </ul>
    </div>}
    {described && suggestions.length === 0 && <p className="mb-3 text-[13px] text-ink-secondary">{t("readyBots.noMatch")}</p>}
    {unfiltered && ranked.length > 0 && <div className="mb-4">
      <h4 className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-ink-secondary">
        <Sparkles size={14} aria-hidden="true" />{t("readyBots.recommended")}
      </h4>
      <ul className="flex flex-col gap-2">
        {ranked.map(({ bot, reasons }) => <PickRow key={bot.id} bot={bot} badges={badgesFor(bot)}
          reason={reasons.includes("apps")
            ? t("readyBots.recommendedApps", { apps: (bot.apps ?? []).filter((slug) => configuredApps.has(slug)).map((slug) => APP_LABELS[slug] ?? slug).join(", ") })
            : t("readyBots.recommendedRecent")}
          onAdd={() => open(bot.id)} />)}
      </ul>
    </div>}
    {unfiltered && recents.length > 0 && <div className="mb-4">
      <h4 className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-ink-secondary">
        <Clock size={14} aria-hidden="true" />{t("readyBots.recent")}
      </h4>
      <ul className="flex flex-col gap-2">
        {recents.map((entry) => { const bot = readyBot(entry.id); if (!bot) return null; return <PickRow key={bot.id} bot={bot} badges={badgesFor(bot)}
          reason={t("readyBots.viewedAgo", { when: relativeTime(entry.at) })} onAdd={() => open(bot.id)} />; })}
      </ul>
    </div>}
    <div className="mb-3 mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t("readyBots.categories")}>
      {[null, ...READY_BOT_CATEGORIES].map((value) => <button key={value ?? "all"} type="button" aria-pressed={category === value}
        onClick={() => setCategory(value)}
        className={cn("rounded-full px-3 py-1 text-[13px] transition-colors",
          category === value ? "bg-ink text-panel" : "bg-raised/70 text-ink-secondary hover:text-ink")}>
        {value ? t(CATEGORY_KEYS[value]) : t("readyBots.all")}
      </button>)}
    </div>
    <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label={t("readyBots.divisions")}>
      {[null, ...READY_BOT_DIVISIONS.filter((value) => (divisionCounts.get(value) ?? 0) > 0)].map((value) => <button key={value ?? "all"} type="button" aria-pressed={division === value}
        onClick={() => setDivision(value)}
        className={cn("rounded-full px-3 py-1 text-[13px] transition-colors",
          division === value ? "bg-ink text-panel" : "bg-raised/70 text-ink-secondary hover:text-ink")}>
        {value ? `${t(DIVISION_KEYS[value])} · ${divisionCounts.get(value)}` : t("readyBots.all")}
      </button>)}
    </div>
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      {page.map((bot) => { const copy = readyBotCopy(bot), partner = bot.partner ? readyBot(bot.partner) : undefined; return <article key={bot.id} data-ready-bot={bot.id} className="flex flex-col rounded-2xl border border-hairline/40 bg-card p-4">
        <div className="flex items-center gap-3">
          <SanRemesAvatar color={bot.look.color} bodyId={bot.look.mascotBody} size={40} animated={false} label={bot.name} />
          <div className="min-w-0 flex-1">
            <h4 className="truncate text-[14px] font-medium text-ink">{bot.name}</h4>
            <p className="truncate text-[12px] text-ink-secondary">{copy.title} · {t(CATEGORY_KEYS[bot.category])}</p>
          </div>
          <AddButton bot={bot} title={copy.title} onClick={() => open(bot.id)} />
        </div>
        <p className="mt-3 text-[13px] leading-[1.45] text-ink-secondary">{copy.description}</p>
        <p className="mt-2 text-[12px] text-ink-secondary">{t("readyBots.bestFor", { text: readyBotBestFor(bot) })}</p>
        {bot.bestFor !== undefined && <p className="mt-1 text-[12px] italic text-ink-tertiary">{t("readyBots.try", { prompt: copy.tryAsking })}</p>}
        <CapabilityBadges badges={badgesFor(bot)} />
        {(bot.apps.length > 0 || bot.routines?.length || partner) && <p className="mt-auto pt-2 text-[12px] text-ink-tertiary">
          {[bot.apps.length > 0 && t("readyBots.worksWith", { apps: bot.apps.map((app) => APP_LABELS[app] ?? app).join(", ") }),
            bot.routines?.length && t("readyBots.pausedRoutine"),
            partner && t("readyBots.pairsWith", { name: partner.name, title: readyBotCopy(partner).title })].filter(Boolean).join(" · ")}
        </p>}
      </article>; })}
    </div>
    {shown < visible.length && (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <p className="text-[12px] leading-4 text-ink-tertiary">{t("readyBots.showing", { shown: Math.min(shown, visible.length), total: visible.length })}</p>
        <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => setShown((count) => count + PAGE_SIZE)}>
          {t("readyBots.showMore")}
        </button>
      </div>
    )}
    {adding && createPortal(<NewBotDialog readyBotId={adding} onClose={() => open(null)} onCreated={(bot) => { onDialog(false); onAdded(bot); }} />, document.body)}
  </section>;
}

function PickRow({ bot, reason, badges, onAdd }: { bot: ReadyBot; reason: string; badges: CapabilityBadge[]; onAdd: () => void }) {
  const copy = readyBotCopy(bot);
  return (
    <li className="flex items-center gap-3 rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
      <SanRemesAvatar color={bot.look.color} bodyId={bot.look.mascotBody} size={32} animated={false} label={bot.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-ink">{bot.name} · {copy.title}</p>
        <p className="truncate text-[12px] text-ink-tertiary">{reason}</p>
        <p className="truncate text-[12px] text-ink-tertiary">{t("readyBots.bestFor", { text: readyBotBestFor(bot) })}</p>
        <CapabilityBadges badges={badges} />
      </div>
      <AddButton bot={bot} title={copy.title} onClick={onAdd} />
    </li>
  );
}

function AddButton({ bot, title, onClick }: { bot: ReadyBot; title: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label={t("readyBots.addAria", { name: bot.name, title })}
    className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-raised px-3 text-[13px] font-medium text-ink hover:bg-raised-hover focus-visible:outline-2 focus-visible:outline-accent">
    <Plus size={14} aria-hidden="true" />{t("readyBots.add")}
  </button>;
}
