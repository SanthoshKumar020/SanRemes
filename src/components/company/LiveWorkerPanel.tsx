import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Clock } from "lucide-react";
import { useStoreDispatch } from "@/state/store-select";
import { t } from "@/lib/i18n";
import { liveWorkerRows } from "@/lib/live-workers";
import { fetchRunning, type RunningTaskRow } from "@/lib/running-tasks";
import { formatElapsed } from "@/lib/working-time";
import { cn } from "@/lib/cn";

/** What every helper is doing right now: the task in progress and the tool
 * running now, past the status bar's counts. Read-only, over the same
 * running data the Running page shows. */
export function LiveWorkerPanel() {
  const dispatch = useStoreDispatch();
  const [rows, setRows] = useState<RunningTaskRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const loadAbort = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    try {
      const payload = await fetchRunning();
      if (controller.signal.aborted) return;
      setRows(payload.rows);
      setNow(payload.now);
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
    const poll = setInterval(() => void load(), 5000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
      loadAbort.current?.abort();
    };
  }, [load]);

  const workers = rows === null ? [] : liveWorkerRows(rows, now);
  const jump = (row: (typeof workers)[number]) => {
    if (row.threadId) dispatch({ type: "switchTask", botId: row.botId, threadId: row.threadId });
  };

  return (
    <section aria-label={t("liveWorkers.title")} data-testid="live-worker-panel" className="border-t border-edge bg-panel px-3 py-2">
      <div className="flex items-center gap-2">
        <Activity size={13} aria-hidden="true" className="shrink-0 text-ink-secondary" />
        <h2 className="text-[12px] font-medium leading-4 text-ink">{t("liveWorkers.title")}</h2>
        <span className="text-[12px] leading-4 text-ink-secondary">{t("liveWorkers.subtitle")}</span>
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-[12px] leading-4 text-danger">{t("liveWorkers.error", { message: error })}</p>
      )}
      {rows === null && !error && <p className="mt-1.5 text-[12px] leading-4 text-ink-secondary">{t("liveWorkers.loading")}</p>}
      {rows !== null && workers.length === 0 && !error && (
        <p className="mt-1.5 text-[12px] leading-4 text-ink-secondary">{t("liveWorkers.empty")}</p>
      )}
      {workers.length > 0 && (
        <ul className="mt-1.5 flex flex-col gap-1">
          {workers.map((worker) => (
            <li key={worker.id} className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", worker.state === "running" ? "bg-success animate-pulse motion-reduce:animate-none" : worker.state === "waiting" ? "bg-warning" : "bg-ink-tertiary")} />
              <button
                type="button"
                onClick={() => jump(worker)}
                disabled={!worker.threadId}
                className={cn("min-w-0 flex-1 truncate text-left text-[12px] leading-4", worker.threadId && "hover:underline")}
                title={worker.threadId ? t("liveWorkers.openChat") : undefined}
              >
                <span className="font-medium text-ink">{worker.botName}</span>
                <span className="text-ink-secondary"> · {worker.title}</span>
                {worker.detail && <span className="text-ink-secondary"> · {worker.detail}</span>}
              </button>
              <span className="flex shrink-0 items-center gap-1 text-[12px] leading-4 text-ink-secondary">
                <Clock size={11} aria-hidden="true" />
                {formatElapsed(worker.elapsedMs)}
                {worker.stalled && <span className="font-medium text-warning">{t("liveWorkers.stalled")}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
