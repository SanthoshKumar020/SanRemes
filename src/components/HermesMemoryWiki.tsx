import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CalendarDays, RefreshCw, Search } from "lucide-react";
import { t } from "@/lib/i18n";
import { buildMemoryWiki, filterMemoryWikiFacts, type MemoryWikiFact } from "@/lib/memory-wiki";
import { api } from "@/state/store";
import { EmptyState } from "./EmptyState";

/** Browsable memory wiki: subject pages and daily logs over the memory that
 * already exists (nyx facts from GET /api/nyx/facts). Read-only — it stores
 * nothing of its own, so with no facts it says so instead of inventing
 * pages. */
export function HermesMemoryWiki() {
  const [facts, setFacts] = useState<MemoryWikiFact[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const loadAbort = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    try {
      const response = (await api("/api/nyx/facts")) as { facts?: MemoryWikiFact[] };
      if (controller.signal.aborted) return;
      setFacts(Array.isArray(response.facts) ? response.facts : []);
      setError(null);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (loadAbort.current === controller) loadAbort.current = null;
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      loadAbort.current?.abort();
    };
  }, [load]);

  const visible = useMemo(() => filterMemoryWikiFacts(facts ?? [], query), [facts, query]);
  const wiki = useMemo(() => buildMemoryWiki(visible), [visible]);
  const selectedSubject = wiki.subjects.find((subject) => subject.name === selected) ?? wiki.subjects[0] ?? null;

  return (
    <section aria-label={t("memoryWiki.title")} data-testid="hermes-memory-wiki" className="rounded-xl border border-hairline/60 bg-card px-3.5 py-3">
      <div className="flex items-center gap-2">
        <BookOpen size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
        <h2 className="text-[13px] font-medium leading-[18px] text-ink">{t("memoryWiki.title")}</h2>
        <span className="text-[12px] leading-4 text-ink-secondary">{t("memoryWiki.subtitle")}</span>
        <button
          type="button"
          onClick={() => void load()}
          className="ml-auto rounded-md p-1 text-ink-secondary hover:bg-raised hover:text-ink"
          title={t("memoryWiki.reload")}
          aria-label={t("memoryWiki.reload")}
        >
          <RefreshCw size={14} />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[12px] leading-4 text-danger">{t("memoryWiki.error", { message: error })}</p>
      )}
      {!facts && !error && <p className="mt-2 text-[12px] leading-4 text-ink-secondary">{t("memoryWiki.loading")}</p>}
      {facts && facts.length === 0 && !error && (
        <EmptyState icon={BookOpen} title={t("memoryWiki.emptyTitle")} body={t("memoryWiki.emptyBody")} />
      )}
      {facts && facts.length > 0 && (
        <>
          <label className="mt-3 flex items-center gap-2 rounded-lg border border-hairline/60 bg-inset px-2.5 py-1.5">
            <Search size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
            <span className="sr-only">{t("memoryWiki.search")}</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("memoryWiki.search")}
              className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-tertiary"
            />
          </label>
          {visible.length === 0 && (
            <p className="mt-3 text-[12px] leading-4 text-ink-secondary">{t("memoryWiki.noMatch")}</p>
          )}
          {visible.length > 0 && (
            <div className="mt-3 grid gap-3 sm:grid-cols-[180px_1fr]">
              <div>
                <h3 className="text-[11px] font-medium uppercase tracking-wide text-ink-secondary">{t("memoryWiki.subjects")}</h3>
                <ul className="mt-1 space-y-1">
                  {wiki.subjects.map((subject) => (
                    <li key={subject.name}>
                      <button
                        type="button"
                        onClick={() => setSelected(subject.name)}
                        aria-pressed={selectedSubject?.name === subject.name}
                        className={`w-full rounded-lg px-2.5 py-1.5 text-left text-[13px] leading-[18px] ${selectedSubject?.name === subject.name ? "bg-raised font-medium text-ink" : "text-ink-secondary hover:bg-raised hover:text-ink"}`}
                      >
                        {subject.name} · {subject.facts.length}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                {selectedSubject && (
                  <>
                    <h3 className="text-[11px] font-medium uppercase tracking-wide text-ink-secondary">{selectedSubject.name}</h3>
                    <ul className="mt-1 space-y-1.5">
                      {selectedSubject.facts.map((fact) => (
                        <li key={fact.id} className="rounded-lg bg-inset px-2.5 py-2 text-[13px] leading-[18px] text-ink">
                          <span className="text-ink-secondary">{fact.predicate} </span>
                          {fact.value}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </div>
          )}
          {wiki.days.length > 0 && (
            <div className="mt-4">
              <h3 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-secondary">
                <CalendarDays size={12} aria-hidden="true" />
                {t("memoryWiki.dailyLog")}
              </h3>
              <ul className="mt-1 space-y-2">
                {wiki.days.map((day) => (
                  <li key={day.date}>
                    <div className="text-[12px] font-medium leading-4 text-ink">{day.date}</div>
                    <ul className="mt-0.5 space-y-1">
                      {day.facts.map((fact) => (
                        <li key={fact.id} className="text-[12px] leading-[16px] text-ink-secondary">
                          {fact.subject} {fact.predicate} {fact.value}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
