import { useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, FileText, MessageSquare, Table2 } from "lucide-react";

import { DATA_ROUTES } from "../../shared/data-surface";
import { firstWinState } from "@/lib/first-win";
import { t } from "@/lib/i18n";
import { outcomeTemplate } from "@/lib/outcome-templates";
import { promptForShelfEntry, weeklyRoutineInput } from "@/lib/repeat-weekly";
import { SHELF_LIMIT, shelfDownload, shelfEntries, type ShelfEntry } from "@/lib/results-shelf";
import { firstSentPrompt, saveTemplateFromOutcome } from "@/lib/saved-templates";
import { ResultsLibrary } from "./ResultsLibrary";
import { CsvCleaningDiff } from "./CsvCleaningDiff";
import { useShowThreads } from "@/lib/thread-preferences";
import { api, openBot, useStore, type Action, type Bot } from "@/state/store";

function entryIcon(kind: ShelfEntry["kind"]) {
  if (kind === "data") return <Table2 size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />;
  if (kind === "file") return <FileText size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />;
  return <MessageSquare size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />;
}

/** Open the chat a shelf result came from, without jumping to one message. */
export function openShelfChat(entry: ShelfEntry, state: { bots: readonly Bot[] }, dispatch: (action: Action) => void, showThreads: boolean): void {
  const bot = state.bots.find((candidate) => candidate.id === entry.botId);
  if (bot) openBot(dispatch, bot, showThreads);
  else dispatch({ type: "select", id: entry.botId });
}

/** Open a shelf result where it lives: the data card, the file download, or the chat message it came from. */
export function openShelfEntry(entry: ShelfEntry, state: { bots: readonly Bot[] }, dispatch: (action: Action) => void, showThreads: boolean): void {
  if (entry.kind === "data" && entry.cardId) {
    dispatch({ type: "openDataResult", botId: entry.resultBotId ?? entry.botId, cardId: entry.cardId });
    return;
  }
  if (entry.kind === "file") {
    const download = shelfDownload(entry);
    if (download) window.open(download.url, "_blank", "noopener");
    return;
  }
  openShelfChat(entry, state, dispatch, showThreads);
  dispatch({ type: "focusMessage", threadId: entry.threadId, messageId: entry.messageId });
}

/** The completed tables, reports, and draft files in one place: open the result, download it, or go to
 * the chat it came from. The shelf stays hidden until a first result lands. The server lists results
 * across every thread; the loaded chats below fill in until that fetch lands, and anything it misses. */
export function ResultsShelf() {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const firstWin = firstWinState(state.bots, state.config?.onboarding);
  const clientEntries = useMemo(
    () => shelfEntries(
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
    api<{ entries: ShelfEntry[] }>("/api/results")
      .then((r) => { if (alive && Array.isArray(r?.entries)) setServerEntries(r.entries); })
      .catch(() => {});
    return () => { alive = false; };
  }, [clientKey]);
  const entries = useMemo(() => {
    if (!serverEntries) return clientEntries;
    const templateId = firstWin.status === "ready" ? firstWin.templateId : null;
    const resultMessageId = firstWin.status === "ready" ? firstWin.resultMessageId : null;
    const withTemplate = (list: ShelfEntry[]) => templateId && resultMessageId
      ? list.map((entry) => entry.messageId === resultMessageId ? { ...entry, templateId } : entry)
      : list;
    const seen = new Set(serverEntries.map((entry) => entry.id));
    return withTemplate([...serverEntries, ...clientEntries.filter((entry) => !seen.has(entry.id))])
      .sort((a, b) => b.at - a.at)
      .slice(0, SHELF_LIMIT);
  }, [serverEntries, clientEntries, firstWin]);
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const [repeated, setRepeated] = useState<ReadonlySet<string>>(new Set());
  const [showLibrary, setShowLibrary] = useState(false);
  const [exported, setExported] = useState<Record<string, string>>({});
  const [exportError, setExportError] = useState<string | null>(null);
  const [busyExport, setBusyExport] = useState<string | null>(null);
  if (entries.length === 0) return null;

  const openEntry = (entry: ShelfEntry) => openShelfEntry(entry, state, dispatch, showThreads);
  const goToChat = (entry: ShelfEntry) => openShelfChat(entry, state, dispatch, showThreads);

  const downloadEntry = async (entry: ShelfEntry) => {
    if (entry.kind === "data" && entry.cardId) {
      setBusyExport(entry.id);
      setExportError(null);
      try {
        const result = await api<{ path?: string }>(DATA_ROUTES.export(entry.resultBotId ?? entry.botId), {
          method: "POST",
          body: JSON.stringify({ cardId: entry.cardId, format: "csv" }),
        });
        if (result?.path) setExported((prev) => ({ ...prev, [entry.id]: result.path! }));
      } catch (cause) {
        setExportError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        setBusyExport(null);
      }
      return;
    }
    const download = shelfDownload(entry);
    if (!download) return;
    const anchor = document.createElement("a");
    anchor.href = download.url;
    anchor.download = download.name;
    anchor.click();
    if (download.url.startsWith("blob:")) setTimeout(() => URL.revokeObjectURL(download.url), 1000);
  };

  const saveAsTemplate = (entry: ShelfEntry) => {
    const template = entry.templateId ? outcomeTemplate(entry.templateId) : undefined;
    if (!template) return;
    const owner = state.bots.find((bot) => bot.id === entry.botId)
      ?? state.groups.find((group) => group.id === entry.botId);
    const firstTask = owner ? firstSentPrompt(owner.messages ?? []) : undefined;
    saveTemplateFromOutcome(template, firstTask ? { firstTask } : undefined);
    setSaved((prev) => new Set([...prev, entry.id]));
  };

  const repeatWeekly = (entry: ShelfEntry, prompt: string) => {
    dispatch({ type: "createRoutine", input: weeklyRoutineInput(entry, prompt) });
    setRepeated((prev) => new Set([...prev, entry.id]));
  };

  return (
    <section data-home-section="results" aria-label={t("results.title")}>
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("results.title")}</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {entries.map((entry) => {
          const prompt = promptForShelfEntry(entry, state.bots);
          const owner = state.bots.find((bot) => bot.id === entry.botId)
            ?? state.groups.find((group) => group.id === entry.botId);
          return (
          <li key={entry.id} className="rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-3">
              {entryIcon(entry.kind)}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-ink">{entry.title}</p>
                <p className="truncate text-[12px] text-ink-tertiary">{entry.detail}</p>
                {exported[entry.id] && <p className="truncate text-[12px] text-ink-tertiary">{t("results.savedFile", { path: exported[entry.id] })}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" onClick={() => openEntry(entry)}
                  className="ui-button ui-button-sm touch:min-h-10">
                  <ExternalLink size={13} aria-hidden="true" /> {t("results.open")}
                </button>
                <button type="button" disabled={busyExport === entry.id} onClick={() => void downloadEntry(entry)}
                  className="ui-button ui-button-sm touch:min-h-10">
                  <Download size={13} aria-hidden="true" /> {t("results.download")}
                </button>
                <button type="button" onClick={() => goToChat(entry)}
                  className="ui-button ui-button-sm touch:min-h-10">
                  {t("results.goToChat")}
                </button>
                {entry.templateId && (
                  <button type="button" disabled={saved.has(entry.id)} onClick={() => saveAsTemplate(entry)}
                    className="ui-button ui-button-sm touch:min-h-10">
                    {saved.has(entry.id) ? t("results.savedAsTemplate") : t("results.saveAsTemplate")}
                  </button>
                )}
                {prompt && (
                  <button type="button" disabled={repeated.has(entry.id)} onClick={() => repeatWeekly(entry, prompt)}
                    className="ui-button ui-button-sm touch:min-h-10">
                    {repeated.has(entry.id) ? t("results.repeatingWeekly") : t("results.repeatWeekly")}
                  </button>
                )}
              </div>
            </div>
            {entry.kind === "table" && entry.templateId === "clean-csv" && (
              <CsvCleaningDiff entry={entry} messages={owner?.messages ?? []} />
            )}
          </li>
          );
        })}
      </ul>
      {exportError && <p role="alert" className="mt-2 text-[13px] leading-[18px] text-danger">{exportError}</p>}
      <div className="mt-2">
        <button type="button" onClick={() => setShowLibrary((prev) => !prev)} className="ui-button ui-button-sm touch:min-h-10">
          {t("results.viewAll")}
        </button>
      </div>
      {showLibrary && <ResultsLibrary />}
    </section>
  );
}
