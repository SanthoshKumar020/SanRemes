import { useMemo, useState } from "react";
import { CalendarClock, ExternalLink, Play } from "lucide-react";

import { t } from "@/lib/i18n";
import { routineDateTime, routineRunLabel, routineRunText, routineRunTime, routineRunTone } from "@/lib/routine-display";
import { isCountedSkip, type RoutineRun } from "@/lib/routines";
import { useShowThreads } from "@/lib/thread-preferences";
import { openThread, useStore } from "@/state/store";
import { SettingsGroup } from "./SettingsPrimitives";
import { cn } from "@/lib/cn";

const SHOWN_RUNS = 20;

function SessionRow({ run }: { run: RoutineRun }) {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const [starting, setStarting] = useState(false);
  const [runError, setRunError] = useState(false);
  const bot = state.bots.find((candidate) => candidate.id === run.botId);
  const threadId = run.resultsThreadId ?? run.threadId ?? run.sourceThreadId;
  const outcome = routineRunText(run, run.error ? "error" : "output");
  const live = run.status === "queued" || run.status === "running" || run.status === "waiting";

  const open = () => {
    if (!bot || !threadId) return;
    dispatch({ type: "toggleAppSettings", open: false });
    openThread(dispatch, { botId: bot.id, threadId }, state, showThreads);
  };

  const runAgain = () => {
    if (starting) return;
    setStarting(true);
    setRunError(false);
    dispatch({
      type: "runRoutine",
      routineId: run.routineId,
      onError: () => setRunError(true),
      onSettled: () => setStarting(false),
    });
  };

  return (
    <li className="rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
      <div className="flex items-start gap-3">
        <CalendarClock size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-secondary" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="min-w-0 truncate text-[13px] font-medium text-ink">{run.routineName}</span>
            <span className={cn("shrink-0 text-[12px] font-medium", routineRunTone(run))}>{routineRunLabel(run)}</span>
          </div>
          <div className="mt-0.5 text-[12px] text-ink-secondary">
            {bot?.name ?? run.botId}
            {` · ${routineDateTime(routineRunTime(run))}`}
            {run.finishedAt ? ` – ${routineDateTime(run.finishedAt)}` : ""}
          </div>
          {outcome && <div className="mt-1 line-clamp-2 text-[13px] leading-[18px] text-ink-secondary">{outcome}</div>}
          {runError && <div role="alert" className="mt-1 text-[12px] text-danger">{t("clarity.sessions.runFailed")}</div>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {threadId && bot && (
            <button
              type="button"
              onClick={open}
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-medium text-ink-secondary hover:bg-ink/[0.06] hover:text-ink"
            >
              <ExternalLink size={13} aria-hidden="true" />
              {t("clarity.sessions.openThread")}
            </button>
          )}
          {!live && (
            <button
              type="button"
              onClick={runAgain}
              disabled={starting}
              className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-medium text-ink-secondary hover:bg-ink/[0.06] hover:text-ink disabled:opacity-50"
            >
              <Play size={13} aria-hidden="true" />
              {t("clarity.sessions.runAgain")}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

export function ComputerSessionsSection() {
  const { state, dispatch } = useStore();
  const runs = useMemo(
    () => state.routineRuns
      .filter((run) => !isCountedSkip(run))
      .sort((a, b) => routineRunTime(b) - routineRunTime(a))
      .slice(0, SHOWN_RUNS),
    [state.routineRuns],
  );

  const openRoutines = () => {
    dispatch({ type: "toggleAppSettings", open: false });
    dispatch({ type: "showRoutines", view: "list" });
  };

  return (
    <SettingsGroup label={t("clarity.sessions.title")} description={t("clarity.sessions.line")} block="sessions">
      {runs.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.sessions.empty")}</p>
          <button type="button" onClick={openRoutines} className="ui-button ui-button-sm">
            <CalendarClock size={14} aria-hidden="true" />
            {t("clarity.day.openRoutines")}
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {runs.map((run) => <SessionRow key={run.id} run={run} />)}
        </ul>
      )}
    </SettingsGroup>
  );
}
