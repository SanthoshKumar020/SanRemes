import { useEffect, useMemo, useState } from "react";
import { Download, Pin, PinOff, Search } from "lucide-react";

import { firstWinState } from "@/lib/first-win";
import { t } from "@/lib/i18n";
import {
  libraryEntries,
  libraryEntriesToCsv,
  libraryEntriesToPdf,
  pinLibraryEntry,
  searchLibraryEntries,
  sortLibraryEntries,
  unpinLibraryEntry,
  usePinnedLibraryEntries,
} from "@/lib/results-library";
import { mergeServerEntries, type ShelfEntry } from "@/lib/results-shelf";
import { useShowThreads } from "@/lib/thread-preferences";
import { api, useStore } from "@/state/store";
import { openShelfEntry } from "./ResultsShelf";

function download(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Every result across chats, with search, pins and export: pinned results first, then newest first.
 * The server lists results across every thread; the loaded chats below fill in until that fetch
 * lands, and anything it misses. */
export function ResultsLibrary() {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const firstWin = firstWinState(state.bots, state.config?.onboarding);
  const clientEntries = useMemo(
    () => libraryEntries(
      state.bots,
      state.groups,
      firstWin.status === "ready" ? { templateId: firstWin.templateId, resultMessageId: firstWin.resultMessageId } : undefined,
    ),
    [state.bots, state.groups, firstWin],
  );
  const [serverEntries, setServerEntries] = useState<ShelfEntry[] | null>(null);
  const clientKey = clientEntries.map((entry) => entry.id).join(",");
  useEffect(() => {
    let alive = true;
    api<{ entries: ShelfEntry[] }>("/api/results/library")
      .then((r) => { if (alive && Array.isArray(r?.entries)) setServerEntries(r.entries); })
      .catch(() => {});
    return () => { alive = false; };
  }, [clientKey]);
  const entries = useMemo(
    () => serverEntries
      ? mergeServerEntries(serverEntries, clientEntries, firstWin.status === "ready" ? { templateId: firstWin.templateId, resultMessageId: firstWin.resultMessageId } : undefined)
      : clientEntries,
    [serverEntries, clientEntries, firstWin],
  );
  const pins = usePinnedLibraryEntries();
  const [query, setQuery] = useState("");
  const [busyPdf, setBusyPdf] = useState(false);
  const shown = useMemo(() => sortLibraryEntries(searchLibraryEntries(entries, query), pins), [entries, query, pins]);
  if (entries.length === 0) return null;

  const exportCsv = () => download("results-library.csv", new Blob([libraryEntriesToCsv(shown)], { type: "text/csv" }));
  const exportPdf = async () => {
    setBusyPdf(true);
    try {
      download("results-library.pdf", new Blob([await libraryEntriesToPdf(shown) as BlobPart], { type: "application/pdf" }));
    } finally {
      setBusyPdf(false);
    }
  };

  return (
    <section data-results-library aria-label={t("resultsLibrary.title")} className="mt-3">
      <h3 className="text-[15px] font-semibold leading-6 text-ink">{t("resultsLibrary.title")}</h3>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg bg-inset px-3">
          <Search size={15} className="shrink-0 text-ink-secondary" aria-hidden="true" />
          <input value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder={t("resultsLibrary.searchPlaceholder")} aria-label={t("resultsLibrary.search")}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-ink placeholder:text-ink-tertiary focus:outline-none" />
        </div>
        <button type="button" onClick={exportCsv} className="ui-button ui-button-sm touch:min-h-10">
          <Download size={13} aria-hidden="true" /> {t("resultsLibrary.exportCsv")}
        </button>
        <button type="button" disabled={busyPdf} onClick={() => void exportPdf()} className="ui-button ui-button-sm touch:min-h-10">
          <Download size={13} aria-hidden="true" /> {t("resultsLibrary.exportPdf")}
        </button>
      </div>
      {shown.length === 0 ? (
        <p role="status" className="mt-2 text-[13px] text-ink-secondary">{t("resultsLibrary.empty")}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {shown.map((entry) => {
            const pinned = pins.has(entry.id);
            return (
              <li key={entry.id} className="rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => openShelfEntry(entry, state, dispatch, showThreads)}
                      className="block min-w-0 truncate text-left text-[13px] font-medium text-ink underline-offset-2 hover:underline">
                      {entry.title}
                    </button>
                    <p className="truncate text-[12px] text-ink-tertiary">{entry.detail}</p>
                  </div>
                  <button type="button" onClick={() => (pinned ? unpinLibraryEntry(entry.id) : pinLibraryEntry(entry.id))}
                    aria-label={t(pinned ? "resultsLibrary.unpin" : "resultsLibrary.pin")}
                    title={t(pinned ? "resultsLibrary.unpin" : "resultsLibrary.pin")}
                    className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-ink/[0.06] hover:text-ink">
                    {pinned ? <PinOff size={14} aria-hidden="true" /> : <Pin size={14} aria-hidden="true" />}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
