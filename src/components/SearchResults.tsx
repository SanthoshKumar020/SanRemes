import { useEffect, useState } from "react";
import { GitBranch, Wrench } from "lucide-react";
import { api, useStore, formatTime } from "@/state/store";
import { BotAvatar } from "./Avatar";
import { cn } from "@/lib/cn";
import type { SearchHit } from "@/lib/search-hit";
import { allSearchChats, DEFAULT_SEARCH_FILTERS, searchServerParams, type SearchFilters } from "@/lib/search-filters";
import { t } from "@/lib/i18n";
import { SearchHitPreviewDialog } from "./SearchHitPreview";

export const MIN_QUERY = 2;
const DEBOUNCE_MS = 250;

export function SearchResults({ query, onLanded }: { query: string; onLanded: () => void }) {
  const { state } = useStore();
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<SearchHit | null>(null);
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_SEARCH_FILTERS);
  const q = query.trim();
  const selected = state.bots.find((bot) => bot.id === state.selectedId)
    ?? state.groups.find((group) => group.id === state.selectedId)
    ?? state.bots[0];
  const currentThreadId = selected?.threadId;

  useEffect(() => {
    if (q.length < MIN_QUERY) {
      setHits(null);
      setError(null);
      return;
    }
    setHits(null);
    setError(null);
    let alive = true;
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ q, limit: "40" });
      if (filters.scope === "this" && currentThreadId) params.set("threadId", currentThreadId);
      if (filters.scope === "all" && filters.chatId) params.set("chatId", filters.chatId);
      for (const [key, value] of Object.entries(searchServerParams(filters))) params.set(key, String(value));
      api(`/api/search?${params}`)
        .then((r: { hits: SearchHit[] }) => alive && (setHits(r.hits), setError(null)))
        .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    }, DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [q, filters.scope, filters.chatId, filters.date, filters.type, currentThreadId]);

  if (q.length < MIN_QUERY) return null;

  const chatOptions = allSearchChats(state.bots, state.groups);
  const shown = hits;
  const setScope = (scope: SearchFilters["scope"]) => setFilters((prev) => ({ ...prev, scope, chatId: null }));

  return (
    <div className="mt-2 border-t border-hairline/40 pt-2">
      <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wide text-ink-secondary">
        {shown ? t("search.messagesCount", { count: `${shown.length}${(hits?.length ?? 0) === 40 ? "+" : ""}` }) : t("search.messages")}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2">
        <div role="group" aria-label={t("search.filterScope")} className="flex rounded-lg bg-inset p-0.5">
          {(["this", "all"] as const).map((scope) => (
            <button key={scope} type="button" aria-pressed={filters.scope === scope}
              onClick={() => setScope(scope)}
              className={cn("rounded-md px-2 py-1 text-[12px] leading-4",
                filters.scope === scope ? "bg-raised font-medium text-ink" : "text-ink-secondary hover:text-ink")}>
              {scope === "this" ? t("search.scopeThisChat") : t("search.scopeAllChats")}
            </button>
          ))}
        </div>
        {filters.scope === "all" && (
          <select aria-label={t("search.filterBot")} value={filters.chatId ?? ""}
            onChange={(event) => setFilters((prev) => ({ ...prev, chatId: event.target.value || null }))}
            className="min-w-0 max-w-[140px] truncate rounded-lg bg-inset px-2 py-1 text-[12px] leading-4 text-ink focus:outline-none">
            <option value="">{t("search.filterAllBots")}</option>
            {chatOptions.map((chat) => <option key={chat.id} value={chat.id}>{chat.name}</option>)}
          </select>
        )}
        <select aria-label={t("search.filterDate")} value={filters.date}
          onChange={(event) => setFilters((prev) => ({ ...prev, date: event.target.value as SearchFilters["date"] }))}
          className="rounded-lg bg-inset px-2 py-1 text-[12px] leading-4 text-ink focus:outline-none">
          <option value="any">{t("search.filterAnyTime")}</option>
          <option value="today">{t("search.filterToday")}</option>
          <option value="week">{t("search.filterPastWeek")}</option>
          <option value="month">{t("search.filterPastMonth")}</option>
        </select>
        <select aria-label={t("search.filterType")} value={filters.type}
          onChange={(event) => setFilters((prev) => ({ ...prev, type: event.target.value as SearchFilters["type"] }))}
          className="rounded-lg bg-inset px-2 py-1 text-[12px] leading-4 text-ink focus:outline-none">
          <option value="all">{t("search.filterAllTypes")}</option>
          <option value="yours">{t("search.filterYours")}</option>
          <option value="replies">{t("search.filterBotReplies")}</option>
          <option value="activity">{t("search.filterActivity")}</option>
        </select>
      </div>
      {error && <div className="px-3 py-2 text-[13px] text-danger">{t("search.failed", { error })}</div>}
      {shown && shown.length === 0 && !error && <div className="px-3 py-3 text-[13px] text-ink-secondary">{t("search.noMatch", { query: q })}</div>}
      {shown?.map((hit) => {
        const bot = hit.botId ? state.bots.find((b) => b.id === hit.botId) : undefined;
        const before = hit.snippet.slice(0, hit.matchStart);
        const match = hit.snippet.slice(hit.matchStart, hit.matchStart + hit.matchLength);
        const after = hit.snippet.slice(hit.matchStart + hit.matchLength);
        return (
          <button
            key={`${hit.threadId}:${hit.messageId}`}
            onClick={() => setPreview(hit)}
            className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-raised/60"
          >
            {bot ? (
              <BotAvatar bot={bot} state="idle" size={26} animated={false} />
            ) : (
              <span className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-raised text-[11px] text-ink-secondary">#</span>
            )}
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-1.5 text-[12px] text-ink-secondary">
                <span className="truncate font-medium text-ink">{hit.from ?? hit.name}</span>
                {hit.task ? <span className="truncate">· {hit.task}</span> : null}
                <span className="ml-auto shrink-0 tabular-nums">{formatTime(hit.at)}</span>
              </span>
              <span dir="auto" className={cn("mt-0.5 line-clamp-2 text-[13px] leading-snug", hit.role === "user" ? "text-ink" : "text-ink-secondary")}>
                {hit.kind === "activity" && <Wrench size={11} className="mr-1 inline text-ink-secondary" />}
                {before}
                <mark className="rounded-sm bg-accent/25 px-0.5 text-ink">{match}</mark>
                {after}
              </span>
              {!hit.onActivePath && (
                <span className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-secondary">
                  <GitBranch size={10} /> {t("search.otherVersion")}
                </span>
              )}
            </span>
          </button>
        );
      })}
      {preview && (
        <SearchHitPreviewDialog
          hit={preview}
          onClose={() => setPreview(null)}
          onLanded={() => { setPreview(null); onLanded(); }}
        />
      )}
    </div>
  );
}
