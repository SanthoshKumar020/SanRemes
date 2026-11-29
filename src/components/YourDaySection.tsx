import { useEffect, useMemo, useState } from "react";
import { CalendarClock, ChevronRight } from "lucide-react";

import { appCatalogMemory, loadAppCatalog } from "@/lib/app-catalog-cache";
import { hasActiveConnection } from "@/lib/connector-status";
import { preloadConnectedApps } from "@/lib/connected-apps";
import { t } from "@/lib/i18n";
import { routineDateTime, routineNextLabel, routineRunLabel, routineRunTime, routineRunTone } from "@/lib/routine-display";
import { isCountedSkip, type Routine, type RoutineRun } from "@/lib/routines";
import { useShowThreads } from "@/lib/thread-preferences";
import { openThread, useStore } from "@/state/store";
import { cn } from "@/lib/cn";

const MAX_ROWS = 5;

function dayBounds(now = new Date()): { start: number; end: number } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return { start: start.getTime(), end: end.getTime() };
}

interface AppsState {
  labels: Map<string, string>;
  connected: string[];
  refused: boolean;
}

/** The person's day, surfaced from what already exists: today's routines and runs, and the apps that are connected.
 * Nothing here is a new backend: routines come from the routines view, apps from the connected-apps settings. */
export function YourDaySection() {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const [apps, setApps] = useState<AppsState | null>(null);
  const { start, end } = useMemo(dayBounds, []);

  useEffect(() => {
    let alive = true;
    const labels = new Map((appCatalogMemory()?.cards ?? []).map((card) => [card.slug, card.label]));
    void Promise.all([
      preloadConnectedApps(),
      loadAppCatalog().catch(() => null),
    ]).then(([inventory, catalog]) => {
      if (!alive) return;
      for (const card of catalog?.cards ?? []) labels.set(card.slug, card.label);
      setApps({
        labels,
        connected: Object.entries(inventory.services)
          .filter(([, status]) => hasActiveConnection(status))
          .map(([slug]) => slug),
        refused: inventory.refused === true,
      });
    }).catch(() => {
      if (alive) setApps({ labels, connected: [], refused: false });
    });
    return () => {
      alive = false;
    };
  }, []);

  const dueRoutines = useMemo(
    () => state.routines
      .filter((routine) => routine.enabled && routine.nextRunAt != null && routine.nextRunAt <= end)
      .sort((a, b) => (a.nextRunAt ?? 0) - (b.nextRunAt ?? 0))
      .slice(0, MAX_ROWS),
    [state.routines, end],
  );
  const runsToday = useMemo(
    () => state.routineRuns
      .filter((run) => !isCountedSkip(run) && routineRunTime(run) >= start && routineRunTime(run) <= end)
      .sort((a, b) => routineRunTime(b) - routineRunTime(a))
      .slice(0, MAX_ROWS),
    [state.routineRuns, start, end],
  );
  const routinesReady = state.routinesLoadState === "ready";
  const loaded = routinesReady && apps !== null;
  const empty = loaded && dueRoutines.length === 0 && runsToday.length === 0 && (apps?.refused || apps?.connected.length === 0);

  const openRoutines = (routine?: Routine) => {
    dispatch({ type: "showRoutines", view: "list", ...(routine ? { routineId: routine.id } : {}) });
  };
  const openRun = (run: RoutineRun) => {
    const bot = state.bots.find((candidate) => candidate.id === run.botId);
    const threadId = run.resultsThreadId ?? run.threadId ?? run.sourceThreadId;
    if (!bot || !threadId) return;
    openThread(dispatch, { botId: bot.id, threadId }, state, showThreads);
  };
  const openApps = () => dispatch({ type: "toggleAppSettings", open: true, section: "connected-apps" });

  return (
    <section data-home-section="your-day" aria-label={t("clarity.day.title")}>
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("clarity.day.title")}</h2>
      {!loaded && <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("clarity.day.checking")}</p>}
      {loaded && empty && (
        <div className="mt-1 flex flex-col items-start gap-3">
          <p className="text-[13px] leading-[18px] text-ink-secondary">{t("clarity.day.empty")}</p>
          <button type="button" onClick={() => openRoutines()} className="ui-button ui-button-sm">
            <CalendarClock size={14} aria-hidden="true" />
            {t("clarity.day.openRoutines")}
          </button>
        </div>
      )}
      {loaded && !empty && (
        <div className="mt-1 flex flex-col gap-4">
          <div>
            <h3 className="text-[13px] font-medium leading-[18px] text-ink-secondary">{t("clarity.day.routines")}</h3>
            {dueRoutines.length === 0 ? (
              <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("clarity.day.noRoutines")}</p>
            ) : (
              <ul className="mt-1 flex flex-col">
                {dueRoutines.map((routine) => (
                  <li key={routine.id}>
                    <button
                      type="button"
                      onClick={() => openRoutines(routine)}
                      className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-ink/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium leading-[18px] text-ink">{routine.name}</span>
                        <span className="block truncate text-[12px] leading-4 text-ink-secondary">{routineNextLabel(routine)}</span>
                      </span>
                      <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-ink-tertiary rtl:-scale-x-100" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="text-[13px] font-medium leading-[18px] text-ink-secondary">{t("clarity.day.runs")}</h3>
            {runsToday.length === 0 ? (
              <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("clarity.day.noRuns")}</p>
            ) : (
              <ul className="mt-1 flex flex-col">
                {runsToday.map((run) => {
                  const threadId = run.resultsThreadId ?? run.threadId ?? run.sourceThreadId;
                  return (
                    <li key={run.id}>
                      <button
                        type="button"
                        onClick={() => openRun(run)}
                        disabled={!threadId}
                        className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-ink/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium leading-[18px] text-ink">{run.routineName}</span>
                          <span className="block truncate text-[12px] leading-4 text-ink-secondary">
                            {routineDateTime(routineRunTime(run))}
                          </span>
                        </span>
                        <span className={cn("shrink-0 text-[12px] font-medium", routineRunTone(run))}>{routineRunLabel(run)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {apps && !apps.refused && (
            <div>
              <h3 className="text-[13px] font-medium leading-[18px] text-ink-secondary">{t("clarity.day.apps")}</h3>
              {apps.connected.length === 0 ? (
                <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("clarity.day.noApps")}</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {apps.connected.map((slug) => (
                    <button
                      key={slug}
                      type="button"
                      onClick={openApps}
                      className="rounded-full border border-hairline/60 bg-card px-2.5 py-1 text-[12px] font-medium text-ink hover:bg-raised"
                    >
                      {apps.labels.get(slug) ?? slug}
                    </button>
                  ))}
                </div>
              )}
              <div className="mt-3">
                <button type="button" onClick={openApps} className="ui-button ui-button-sm">{t("clarity.day.connectApps")}</button>
              </div>
            </div>
          )}
          <div>
            <button type="button" onClick={() => openRoutines()} className="ui-button ui-button-sm">
              <CalendarClock size={14} aria-hidden="true" />
              {t("clarity.day.openRoutines")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
