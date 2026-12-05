import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Loader2, Pause, RefreshCw, Square } from "lucide-react";

import { useStoreDispatch } from "@/state/store-select";
import { useStore } from "@/state/store";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { failedTasks, pausedRoutines, problemRuns, stalledRows } from "@/lib/inflight";
import { fetchTasks, type Task } from "@/lib/tasks";
import { formatElapsed } from "@/lib/working-time";
import { ShowYourWork } from "./ShowYourWork";
import { TOOL_PAGE_TITLE, ToolPage, ToolPageActions, ToolPageHeader } from "./ToolPageShell";
import { fetchRunning, pauseBot, stopBotWork, type RunningTaskRow } from "@/lib/running-tasks";

/** One row's state, readable at a glance: running spins, waiting warns, claimed stays quiet. */
export function RunningStateChip({ state }: { state: RunningTaskRow["state"] }) {
  return (
    <span data-running-state={state} className={cn(
      "mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium",
      state === "running" && "text-accent",
      state === "waiting" && "text-warning",
      state === "claimed" && "text-ink-secondary",
    )}>
      {state === "running"
        ? <Loader2 size={11} aria-hidden="true" className="animate-spin" />
        : <span aria-hidden="true" className={cn("size-1.5 rounded-full", state === "waiting" ? "bg-warning" : "bg-ink-tertiary")} />}
      {t(`running.state.${state}`)}
    </span>
  );
}

/** Everything working right now, in one list: what it is, whose it is, since when, and how to stop it. */
export function RunningTasksPage() {
  const { state } = useStore();
  const dispatch = useStoreDispatch();
  const [rows, setRows] = useState<RunningTaskRow[] | null>(null);
  const [failedTaskList, setFailedTaskList] = useState<Task[] | null>(null);
  const [allTasks, setAllTasks] = useState<Task[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const loadAbort = useRef<AbortController | null>(null);

  const kindLabel = (kind: RunningTaskRow["kind"]) => t(`running.kind.${kind}`);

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
    try {
      const { tasks } = await fetchTasks("failed");
      if (!controller.signal.aborted) setFailedTaskList(failedTasks(tasks));
    } catch {
      if (!controller.signal.aborted) setFailedTaskList([]);
    }
    try {
      const { tasks } = await fetchTasks();
      if (!controller.signal.aborted) setAllTasks(tasks);
    } catch {
      if (!controller.signal.aborted) setAllTasks([]);
    }
  }, []);

  const stalled = rows === null ? [] : stalledRows(rows, now);
  const problems = problemRuns(state.routineRuns ?? []);
  const paused = pausedRoutines(state.routines ?? []);
  const failedCount = problems.length + paused.length + (failedTaskList ?? []).length;
  const problemLabel = (run: (typeof problems)[number]) =>
    run.status === "failed" ? t("running.problemRun.failed")
      : run.status === "missed" ? t("running.problemRun.missed")
        : run.goalStatus === "needs-input" ? t("running.problemRun.needsInput")
          : t("running.problemRun.paused");

  useEffect(() => {
    back.current?.focus({ preventScroll: true });
    void load();
    const poll = setInterval(() => void load(), 5000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
      loadAbort.current?.abort();
    };
  }, [load]);

  const act = async (row: RunningTaskRow, action: "stop" | "pause") => {
    setBusy(`${action}:${row.id}`);
    setError(null);
    try {
      if (action === "stop") await stopBotWork(row.botId);
      else await pauseBot(row.botId);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const jump = (row: RunningTaskRow) => {
    if (row.threadId) dispatch({ type: "switchTask", botId: row.botId, threadId: row.threadId });
  };

  const jumpToSource = (row: RunningTaskRow) => {
    if (!row.source) return;
    if (row.source.kind === "group") dispatch({ type: "switchGroupTask", groupId: row.source.ownerId, threadId: row.source.threadId });
    else dispatch({ type: "switchTask", botId: row.source.ownerId, threadId: row.source.threadId });
  };

  return (
    <ToolPage label={t("running.title")}>
      <ToolPageHeader backLabel={t("automations.back")} onBack={() => dispatch({ type: "showChat" })} backRef={back}>
        <h1 className={TOOL_PAGE_TITLE}>{t("running.title")}</h1>
        <span className="text-[13px] text-ink-secondary">{t("running.subtitle")}</span>
        <ToolPageActions>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-md p-1 text-ink-secondary hover:bg-raised hover:text-ink"
            title={t("running.reload")}
            aria-label={t("running.reload")}
          >
            <RefreshCw size={14} />
          </button>
        </ToolPageActions>
      </ToolPageHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {error && (
          <div role="alert" className="mb-3 rounded-xl border border-hairline/60 bg-card px-3.5 py-3 text-[13px] text-danger">
            {t("running.error", { message: error })}
          </div>
        )}
        {rows === null && !error && <p className="py-6 text-[13px] text-ink-secondary">{t("running.loading")}</p>}
        {rows !== null && rows.length === 0 && !error && (
          <p className="py-6 text-[13px] text-ink-secondary">{t("running.empty")}</p>
        )}
        {rows !== null && rows.length > 0 && (
          <ul className="flex flex-col gap-2">
            {rows.map((row) => (
              <li key={row.id} className="rounded-xl border border-hairline/60 bg-card px-3.5 py-3">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex shrink-0 items-center gap-1.5 rounded-full bg-raised px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                    <Activity size={12} aria-hidden="true" />
                    {kindLabel(row.kind)}
                  </span>
                  <button
                    type="button"
                    onClick={() => jump(row)}
                    disabled={!row.threadId}
                    className={cn("min-w-0 flex-1 text-left", row.threadId && "hover:underline")}
                    title={row.threadId ? t("running.openChat") : undefined}
                  >
                    <span className="block truncate text-[13px] font-medium text-ink">{row.title}</span>
                    <span className="mt-0.5 block truncate text-[12px] text-ink-secondary">
                      {row.botName ?? row.botId}
                      {row.detail ? ` · ${row.detail}` : ""}
                      {` · ${t("running.runningFor", { elapsed: formatElapsed(now - row.startedAt) })}`}
                    </span>
                    {row.source && (
                      <button
                        type="button"
                        onClick={() => jumpToSource(row)}
                        className="mt-0.5 block truncate text-left text-[12px] text-accent-text hover:underline"
                      >
                        {t("jobs.page.taskFrom", { title: row.source.title })}
                      </button>
                    )}
                  </button>
                  <RunningStateChip state={row.state} />
                  <span className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void act(row, "stop")}
                      disabled={busy !== null}
                      className="ui-button ui-button-sm shrink-0"
                      title={t("running.stopHint", { name: row.botName ?? row.botId })}
                    >
                      {busy === `stop:${row.id}` ? t("running.stopping") : <><Square size={13} aria-hidden="true" /> {t("running.stop")}</>}
                    </button>
                    <button
                      type="button"
                      onClick={() => void act(row, "pause")}
                      disabled={busy !== null}
                      className="ui-button ui-button-sm shrink-0"
                      title={t("running.pauseHint", { name: row.botName ?? row.botId })}
                    >
                      {busy === `pause:${row.id}` ? t("running.pausing") : <><Pause size={13} aria-hidden="true" /> {t("running.pause")}</>}
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        {stalled.length > 0 && (
          <section aria-label={t("running.stalled.title")} className="mt-6">
            <h2 className="text-[15px] font-semibold leading-6 text-ink">{t("running.stalled.title")}</h2>
            <p className="mt-0.5 text-[12px] leading-4 text-ink-secondary">{t("running.stalled.body")}</p>
            <ul className="mt-2 flex flex-col gap-2">
              {stalled.map((row) => (
                <li key={row.id} className="rounded-xl border border-warning/40 bg-warning/5 px-3.5 py-3">
                  <button type="button" onClick={() => jump(row)} disabled={!row.threadId}
                    className={cn("min-w-0 w-full text-left", row.threadId && "hover:underline")}>
                    <span className="block truncate text-[13px] font-medium text-ink">{row.title}</span>
                    <span className="mt-0.5 block truncate text-[12px] text-ink-secondary">
                      {row.botName ?? row.botId}
                      {` · ${t("running.stalled.waitingFor", { elapsed: formatElapsed(now - row.startedAt) })}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {failedCount > 0 && (
          <section aria-label={t("running.failedPaused.title")} className="mt-6">
            <h2 className="text-[15px] font-semibold leading-6 text-ink">{t("running.failedPaused.title")}</h2>
            <ul className="mt-2 flex flex-col gap-2">
              {problems.map((run) => (
                <li key={run.id} className="rounded-xl border border-hairline/60 bg-card px-3.5 py-2.5">
                  <span className="block truncate text-[13px] font-medium text-ink">{run.routineName}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-ink-secondary">{problemLabel(run)}</span>
                </li>
              ))}
              {paused.map((routine) => (
                <li key={routine.id} className="rounded-xl border border-hairline/60 bg-card px-3.5 py-2.5">
                  <span className="block truncate text-[13px] font-medium text-ink">{routine.name}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-ink-secondary">{t("running.pausedRoutine")}</span>
                </li>
              ))}
              {(failedTaskList ?? []).map((task) => (
                <li key={task.id} className="rounded-xl border border-hairline/60 bg-card px-3.5 py-2.5">
                  <span className="block truncate text-[13px] font-medium text-ink">{task.title}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-ink-secondary">{t("running.failedTask")}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <ShowYourWork tasks={allTasks ?? []} />
      </div>
    </ToolPage>
  );
}
