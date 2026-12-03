import { useEffect, useMemo, useState } from "react";
import { Download, LoaderCircle } from "lucide-react";

import { requestMessageFile } from "./AttachmentPreview";
import { CsvBeforeAfterView } from "./CsvBeforeAfterView";
import { readTableResponse } from "./TableFilePreview";
import { t } from "@/lib/i18n";
import { csvSourceAttachment, markdownTableToTextTable, type ShelfEntry } from "@/lib/results-shelf";
import { tableCsv, type TextTable } from "@/lib/table-data";
import type { Message } from "@/state/store";

/** A CSV cleaning result opened up: the table the bot returned against the file the person sent, every
 * changed cell highlighted with accept or undo, and the table those decisions leave as a download. The
 * original file is read through the message file route, and parsed off the page's thread like any other
 * table preview. Nothing renders when the result has no table or the thread no longer holds the file
 * it came from. */
export function CsvCleaningDiff({ entry, messages }: { entry: ShelfEntry; messages: readonly Message[] }) {
  const after = useMemo(() => (entry.tableText ? markdownTableToTextTable(entry.tableText) : null), [entry.tableText]);
  const source = useMemo(() => csvSourceAttachment(messages, entry.messageId), [messages, entry.messageId]);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [before, setBefore] = useState<TextTable | null>(null);
  const [error, setError] = useState(false);
  const [decided, setDecided] = useState<TextTable | null>(null);
  useEffect(() => {
    if (!open || !source) return;
    const controller = new AbortController();
    let worker: Worker | undefined;
    setBefore(null);
    setDecided(null);
    setError(false);
    void (async () => {
      try {
        const response = await requestMessageFile(source.path, { threadId: entry.threadId, messageId: source.messageId }, controller.signal);
        const text = await readTableResponse(response, controller.signal);
        controller.signal.throwIfAborted();
        worker = new Worker(new URL("../lib/table-file.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = (event: MessageEvent<{ table?: TextTable; error?: string }>) => {
          if (!controller.signal.aborted && event.data.table) setBefore(event.data.table);
          else if (!controller.signal.aborted) setError(true);
          worker?.terminate();
        };
        worker.onerror = () => {
          if (!controller.signal.aborted) setError(true);
          worker?.terminate();
        };
        worker.postMessage({ text, delimiter: source.delimiter });
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    })();
    return () => {
      controller.abort();
      worker?.terminate();
    };
  }, [open, source, entry.threadId, attempt]);
  if (!after || !source) return null;
  const downloadDecided = () => {
    const table = decided ?? after;
    const url = URL.createObjectURL(new Blob([tableCsv(table.headers, table.rows)], { type: "text/csv" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = source.name;
    document.body.append(anchor);
    try {
      anchor.click();
    } finally {
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };
  return (
    <div className="mt-2 border-t border-hairline/40 pt-2">
      <button type="button" onClick={() => setOpen((prev) => !prev)} className="ui-button ui-button-sm touch:min-h-10">
        {open ? t("results.csvDiff.hide") : t("results.csvDiff.show")}
      </button>
      {open && (
        <div className="mt-2">
          {error ? (
            <p role="alert" className="text-[13px] leading-[18px] text-ink-secondary">
              {t("results.csvDiff.failed")}{" "}
              <button type="button" onClick={() => setAttempt((count) => count + 1)} className="underline">{t("chat.retry")}</button>
            </p>
          ) : !before ? (
            <p role="status" className="flex items-center gap-2 text-[13px] leading-[18px] text-ink-secondary">
              <LoaderCircle size={14} aria-hidden="true" className="animate-spin" />{t("results.csvDiff.loading")}
            </p>
          ) : (
            <>
              <CsvBeforeAfterView before={before} after={after} onChange={setDecided} />
              <button type="button" onClick={downloadDecided} className="ui-button ui-button-sm mt-2 touch:min-h-10">
                <Download size={13} aria-hidden="true" /> {t("results.csvDiff.downloadDecided")}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
