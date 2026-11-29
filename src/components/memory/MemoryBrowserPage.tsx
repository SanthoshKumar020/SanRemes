import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";

import { openBotSettings } from "../bot-panel/panel-link";
import { TOOL_PAGE_TITLE, ToolPage, ToolPageHeader } from "../ToolPageShell";
import { t } from "@/lib/i18n";
import { fetchMemoryDoc, fetchMemoryOverview, MEMORY_INDEX } from "@/lib/memory";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { memoryCounts, memoryEntries, memorySourceLabel, searchMemoryEntries, type MemoryEntry } from "./memory-browser";

/** Every bot's shared memory in one searchable place: what each bot remembers, which bot it belongs to and which
 * file it came from. A result opens that bot's memory page, where the note itself can be read and changed. */
export function MemoryBrowserPage() {
  const dispatch = useStoreDispatch();
  const bots = useStoreSelector((state) => state.bots);
  const mine = useStoreSelector((state) => Boolean(state.config?.team));
  const visible = useMemo(() => bots.filter((bot) => !bot.hidden && bot.memoryEnabled !== false), [bots]);
  const [entries, setEntries] = useState<MemoryEntry[] | null>(null);
  const [failed, setFailed] = useState(0);
  const [query, setQuery] = useState("");
  const [botId, setBotId] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setEntries(null);
    setFailed(0);
    void Promise.all(visible.map(async (bot) => {
      try {
        const overview = await fetchMemoryOverview(bot.id, mine);
        const docs = await Promise.all([MEMORY_INDEX, ...overview.topics.map((topic) => topic.path)]
          .map((path) => fetchMemoryDoc(bot.id, path, mine)));
        return memoryEntries(bot.id, bot.name, docs);
      } catch {
        return null;
      }
    })).then((loaded) => {
      if (!current) return;
      const missed = loaded.filter((found) => found === null).length;
      const found = loaded.flatMap((notes) => notes ?? []);
      found.sort((a, b) => a.botName.localeCompare(b.botName) || a.path.localeCompare(b.path) || (a.line ?? 0) - (b.line ?? 0));
      setFailed(missed);
      setEntries(found);
    });
    return () => { current = false; };
  }, [visible, mine]);

  const counts = useMemo(() => (entries ? memoryCounts(entries) : []), [entries]);
  const shown = useMemo(() => {
    if (!entries) return [];
    const scoped = botId ? entries.filter((entry) => entry.botId === botId) : entries;
    return searchMemoryEntries(scoped, query);
  }, [entries, botId, query]);

  return (
    <ToolPage label={t("memoryBrowser.title")}>
      <ToolPageHeader backLabel={t("automations.back")} onBack={() => dispatch({ type: "showChat" })}>
        <h1 className={TOOL_PAGE_TITLE}>{t("memoryBrowser.title")}</h1>
      </ToolPageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6">
          <label className="flex items-center gap-2 rounded-xl border border-hairline bg-card px-3 py-2">
            <Search size={16} aria-hidden="true" className="shrink-0 text-ink-tertiary" />
            <span className="sr-only">{t("memoryBrowser.search")}</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("memoryBrowser.searchPlaceholder")}
              aria-label={t("memoryBrowser.search")}
              className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-tertiary"
            />
          </label>
          {counts.length > 0 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("memoryBrowser.filter")}>
              <button type="button" aria-pressed={botId === null} onClick={() => setBotId(null)}
                className="rounded-full border border-hairline bg-card px-3 py-1.5 text-[13px] text-ink-secondary aria-pressed:bg-ink aria-pressed:text-app aria-pressed:border-transparent">
                {t("memoryBrowser.all", { count: entries?.length ?? 0 })}
              </button>
              {counts.map((count) => (
                <button key={count.botId} type="button" aria-pressed={botId === count.botId} onClick={() => setBotId(count.botId)}
                  className="rounded-full border border-hairline bg-card px-3 py-1.5 text-[13px] text-ink-secondary aria-pressed:bg-ink aria-pressed:text-app aria-pressed:border-transparent">
                  {t("memoryBrowser.bot", { name: count.botName, count: count.count })}
                </button>
              ))}
            </div>
          )}
          {entries === null ? (
            <p role="status" className="px-6 py-16 text-center text-[14px] text-ink-secondary">{t("skills.loading")}</p>
          ) : entries.length === 0 ? (
            <section aria-label={t("memoryBrowser.empty")} className="flex flex-col items-center px-6 py-16 text-center">
              <h2 className="text-[17px] font-semibold text-ink">{t("memoryBrowser.empty")}</h2>
              <p className="mx-auto mt-2 max-w-sm text-[13px] leading-[18px] text-ink-secondary">{t("memoryBrowser.emptyHint")}</p>
            </section>
          ) : shown.length === 0 ? (
            <section aria-label={t("memoryBrowser.noMatches")} className="flex flex-col items-center px-6 py-16 text-center">
              <h2 className="text-[17px] font-semibold text-ink">{t("memoryBrowser.noMatches")}</h2>
              <p className="mx-auto mt-2 max-w-sm text-[13px] leading-[18px] text-ink-secondary">{t("memoryBrowser.noMatchesHint")}</p>
            </section>
          ) : (
            <ul aria-label={t("memoryBrowser.title")} className="flex flex-col gap-2">
              {shown.map((entry, index) => (
                <li key={`${entry.botId}:${entry.path}:${entry.line ?? "whole"}:${index}`} data-memory-entry={`${entry.botId}:${entry.path}`}
                  className="flex min-w-0 items-start gap-3 rounded-2xl border border-hairline bg-card p-3.5">
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className="text-[14px] leading-[19px] text-ink">{entry.text}</p>
                    <p className="mt-1 truncate text-[12px] text-ink-tertiary">
                      <span dir="auto">{entry.botName}</span>{" · "}{memorySourceLabel(entry.path)}
                    </p>
                  </div>
                  <button type="button" onClick={() => openBotSettings(dispatch, "memory", { botId: entry.botId, page: "memory" })}
                    className="shrink-0 rounded-md px-1.5 py-0.5 text-[13px] font-medium text-accent-text hover:bg-ink/[0.06]">
                    {t("memoryBrowser.open")}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {failed > 0 && entries !== null && (
            <p role="alert" className="text-[13px] text-danger">{t("memoryBrowser.loadPartial", { count: failed })}</p>
          )}
        </div>
      </div>
    </ToolPage>
  );
}
