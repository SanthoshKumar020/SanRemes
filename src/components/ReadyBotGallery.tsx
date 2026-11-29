import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Search } from "lucide-react";
import { stoppedAtBotLimit } from "@/lib/bot-limit";
import { suggestBots } from "@/lib/bot-suggest";
import { SanRemesAvatar } from "./Avatar";
import { NewBotDialog } from "./lazy-screens";
import { READY_BOT_CATEGORIES, READY_BOTS, matchesReadyBot, readyBot, readyBotCopy, type ReadyBot, type ReadyBotCategory } from "@/lib/ready-bots";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";
import { useStore, type Bot } from "@/state/store";

const APP_LABELS: Record<string, string> = {
  gmail: "Gmail", github: "GitHub", discord: "Discord", slack: "Slack", googlecalendar: "Google Calendar",
  notion: "Notion", linear: "Linear", figma: "Figma", gong: "Gong", hubspot: "HubSpot", postiz: "Postiz",
};

const CATEGORY_KEYS: Record<ReadyBotCategory, LocaleKey> = {
  everyday: "readyBots.category.everyday", work: "readyBots.category.work", writing: "readyBots.category.writing",
  design: "readyBots.category.design", sales: "readyBots.category.sales", personal: "readyBots.category.personal",
};

const PAGE_SIZE = 24;

export function ReadyBotGallery({ search, onDialog, onAdded }: {
  search: string;
  /** The New bot dialog is open over Templates, so Templates must leave its keys alone. */
  onDialog: (open: boolean) => void;
  onAdded: (bot: Bot) => void;
}) {
  const [category, setCategory] = useState<ReadyBotCategory | null>(null);
  const [describe, setDescribe] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  useEffect(() => { setShown(PAGE_SIZE); }, [category, search]);
  const suggestions = useMemo(() => suggestBots(describe), [describe]);
  const described = describe.trim().length > 0;
  const { state, dispatch } = useStore();
  const [adding, setAdding] = useState<string | null>(null);
  const open = (id: string | null) => {
    if (id !== null && stoppedAtBotLimit(state)) return;
    // A paired device may not read the host's New bot defaults that the review is filled from.
    if (id !== null && window.ogb?.remoteClient?.active) { dispatch({ type: "newBot", onCreated: onAdded }); return; }
    setAdding(id); onDialog(id !== null);
  };
  const visible = READY_BOTS.filter((bot) => (!category || bot.category === category) && matchesReadyBot(bot, search));
  const page = visible.slice(0, shown);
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
          </div>
          <AddButton bot={bot} title={copy.title} onClick={() => open(bot.id)} />
        </li>; })}
      </ul>
    </div>}
    {described && suggestions.length === 0 && <p className="mb-3 text-[13px] text-ink-secondary">{t("readyBots.noMatch")}</p>}
    <div className="mb-3 mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t("readyBots.categories")}>
      {[null, ...READY_BOT_CATEGORIES].map((value) => <button key={value ?? "all"} type="button" aria-pressed={category === value}
        onClick={() => setCategory(value)}
        className={cn("rounded-full px-3 py-1 text-[13px] transition-colors",
          category === value ? "bg-ink text-panel" : "bg-raised/70 text-ink-secondary hover:text-ink")}>
        {value ? t(CATEGORY_KEYS[value]) : t("readyBots.all")}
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
        <p className="mt-2 text-[12px] italic text-ink-tertiary">{t("readyBots.try", { prompt: copy.tryAsking })}</p>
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

function AddButton({ bot, title, onClick }: { bot: ReadyBot; title: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label={t("readyBots.addAria", { name: bot.name, title })}
    className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-raised px-3 text-[13px] font-medium text-ink hover:bg-raised-hover focus-visible:outline-2 focus-visible:outline-accent">
    <Plus size={14} aria-hidden="true" />{t("readyBots.add")}
  </button>;
}
