import { useCallback, useEffect, useRef, useState } from "react";
import { AlarmClock, CheckCheck, CircleDashed, Clock, Coins, FileText, Hourglass, Inbox, Layers, ListChecks, Pause, ShieldCheck, Timer, Users, Zap } from "lucide-react";
import { useStoreDispatch } from "@/state/store-select";
import { useStore } from "@/state/store";
import { t } from "@/lib/i18n";
import { cronHealthOf, cronHealthSummary } from "@/lib/cron-health";
import { fetchDecisionLedger } from "@/lib/decision-ledger";
import { failedTasks, pausedRoutines, problemRuns, stalledRows } from "@/lib/inflight";
import { fetchReviewQueue } from "@/lib/review-queue";
import { fetchRunning, type RunningTasksPayload } from "@/lib/running-tasks";
import { fetchTasks, type Task } from "@/lib/tasks";
import { formatSpeed, fetchTraceList, fetchUsageSummary, tokenSpeedOf, type TraceListResponse, type UsageSummaryResponse } from "@/lib/token-cost";
import { TokenCostDashboard } from "./TokenCostDashboard";
import { rungBlockers } from "../../server/rung.ts";
import { cn } from "@/lib/cn";

interface DashData {
  reviewCount: number;
  decisionCount: number;
  rungHeld: number;
  liveCount: number;
  stalledCount: number;
  failedPausedCount: number;
  tasksQueued: number;
  tasksRunning: number;
  tasksDone: number;
  tasksFailed: number;
  speed: string | null;
  sessions: number;
  unpriced: number;
  cronFailing: number;
  cronBuckets: string;
  waypoints: number;
  latestStatus: string | null;
  latestName: string | null;
}

/** The dashboard shell: sixteen cards across approvals, jobs, usage and
 * activity. It hosts the Batch A inbox's numbers (live, stalled, failed)
 * and the token/cost dashboard instead of rebuilding either, and any card
 * with no data source yet says so instead of showing a made-up number. */
export function UltimateDashboard() {
  const { state } = useStore();
  const dispatch = useStoreDispatch();
  const [data, setData] = useState<DashData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadAbort = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    try {
      const [review, decisions, running, tasks, summary, traces]: [
        { items: unknown[] },
        { receipts: Array<{ confirmedAt: number | null }> },
        RunningTasksPayload,
        { tasks: Task[] },
        UsageSummaryResponse,
        TraceListResponse,
      ] = await Promise.all([
        fetchReviewQueue(),
        fetchDecisionLedger(),
        fetchRunning(),
        fetchTasks(),
        fetchUsageSummary(),
        fetchTraceList(),
      ]);
      if (controller.signal.aborted) return;
      const byState = (wanted: Task["state"]) => tasks.tasks.filter((task) => task.state === wanted).length;
      const cronRows = cronHealthOf(state.routines ?? [], state.routineRuns ?? []);
      const cron = cronHealthSummary(cronRows);
      const latest = [...(state.routineRuns ?? [])].sort((a, b) => b.createdAt - a.createdAt)[0];
      setData({
        reviewCount: review.items.length,
        decisionCount: decisions.receipts.filter((receipt) => receipt.confirmedAt === null).length,
        rungHeld: tasks.tasks.filter((task) => rungBlockers(task).length > 0).length,
        liveCount: running.rows.filter((row) => row.state === "running").length,
        stalledCount: stalledRows(running.rows, running.now).length,
        failedPausedCount: problemRuns(state.routineRuns ?? []).length + pausedRoutines(state.routines ?? []).length + failedTasks(tasks.tasks).length,
        tasksQueued: byState("queued"),
        tasksRunning: byState("running"),
        tasksDone: byState("done"),
        tasksFailed: byState("failed"),
        speed: formatSpeed(tokenSpeedOf(traces.totals)),
        sessions: traces.roots.length,
        unpriced: summary.total.unpriced,
        cronFailing: cron.failing,
        cronBuckets: t("cronHealth.summary", { daily: cron.daily, weekly: cron.weekly, monthly: cron.monthly, other: cron.other }),
        waypoints: running.waypoints?.length ?? 0,
        latestStatus: latest?.status ?? null,
        latestName: latest?.routineName ?? null,
      });
      setError(null);
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (loadAbort.current === controller) loadAbort.current = null;
    }
  }, [state.routines, state.routineRuns]);

  useEffect(() => {
    void load();
    const poll = setInterval(() => void load(), 30_000);
    return () => {
      clearInterval(poll);
      loadAbort.current?.abort();
    };
  }, [load]);

  const openNeedsYou = () => dispatch({ type: "showNeedsYou" });
  const openRunning = () => dispatch({ type: "showRunning" });

  return (
    <section aria-label={t("dashboard.title")} data-testid="ultimate-dashboard" className="rounded-xl border border-hairline bg-card p-5">
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("dashboard.title")}</h2>
      <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("dashboard.subtitle")}</p>
      {error && (
        <p role="alert" className="mt-2 text-[12px] leading-4 text-danger">{t("dashboard.error", { message: error })}</p>
      )}
      {!data && !error && <p className="mt-2 text-[13px] text-ink-secondary">{t("dashboard.loading")}</p>}
      {data && (
        <div className="mt-4 flex flex-col gap-4">
          <DashboardGroup title={t("dashboard.group.approvals")}>
            <DashCard icon={ShieldCheck} title={t("dashboard.reviewQueue")} value={String(data.reviewCount)} detail={t("dashboard.reviewQueueDetail")} onOpen={openNeedsYou} />
            <DashCard icon={CheckCheck} title={t("dashboard.decisions")} value={String(data.decisionCount)} detail={t("dashboard.decisionsDetail")} onOpen={openNeedsYou} />
            <DashCard icon={ListChecks} title={t("dashboard.rungHeld")} value={String(data.rungHeld)} detail={t("dashboard.rungHeldDetail")} onOpen={openRunning} />
            <DashCard icon={Users} title={t("dashboard.pairing")} value="—" detail={t("dashboard.pairingEmpty")} />
          </DashboardGroup>
          <DashboardGroup title={t("dashboard.group.jobs")}>
            <DashCard icon={Zap} title={t("dashboard.liveWorkers")} value={String(data.liveCount)} detail={t("dashboard.liveWorkersDetail")} onOpen={openRunning} />
            <DashCard icon={Hourglass} title={t("dashboard.stalled")} value={String(data.stalledCount)} detail={t("dashboard.stalledDetail")} onOpen={openRunning} />
            <DashCard icon={Pause} title={t("dashboard.failedPaused")} value={String(data.failedPausedCount)} detail={t("dashboard.failedPausedDetail")} onOpen={openRunning} />
            <DashCard icon={Layers} title={t("dashboard.tasks")} value={String(data.tasksQueued + data.tasksRunning + data.tasksDone + data.tasksFailed)}
              detail={t("dashboard.tasksDetail", { queued: data.tasksQueued, running: data.tasksRunning, done: data.tasksDone, failed: data.tasksFailed })} onOpen={openRunning} />
          </DashboardGroup>
          <DashboardGroup title={t("dashboard.group.usage")}>
            <div data-dashboard-card className="col-span-2">
              <TokenCostDashboard compact />
            </div>
            <DashCard icon={Timer} title={t("dashboard.speed")} value={data.speed ?? t("tokenCost.noSpeedOverall")} detail={t("dashboard.speedDetail")} />
            <DashCard icon={Inbox} title={t("dashboard.sessions")} value={String(data.sessions)} detail={t("dashboard.sessionsDetail")} />
            <DashCard icon={CircleDashed} title={t("dashboard.unpriced")} value={String(data.unpriced)} detail={t("dashboard.unpricedDetail")} />
          </DashboardGroup>
          <DashboardGroup title={t("dashboard.group.activity")}>
            <DashCard icon={AlarmClock} title={t("dashboard.cronHealth")} value={String(data.cronFailing)} detail={data.cronBuckets} />
            <DashCard icon={Clock} title={t("dashboard.waypoints")} value={String(data.waypoints)} detail={t("dashboard.waypointsDetail")} onOpen={openRunning} />
            <DashCard icon={FileText} title={t("dashboard.latestRun")} value={data.latestStatus === null ? t("cronHealth.noRuns") : t(latestStatusKey(data.latestStatus))} detail={data.latestName ?? t("dashboard.latestRunEmpty")} />
            <DashCard icon={Hourglass} title={t("dashboard.eta")} value="—" detail={t("dashboard.etaEmpty")} onOpen={openRunning} />
          </DashboardGroup>
        </div>
      )}
    </section>
  );
}

function latestStatusKey(status: string): "cronHealth.status.completed" | "cronHealth.status.failed" | "cronHealth.status.missed" | "cronHealth.status.cancelled" | "running.state.running" | "running.state.waiting" | "dashboard.status.queued" {
  switch (status) {
    case "completed": return "cronHealth.status.completed";
    case "failed": return "cronHealth.status.failed";
    case "missed": return "cronHealth.status.missed";
    case "cancelled": return "cronHealth.status.cancelled";
    case "running": return "running.state.running";
    case "waiting": return "running.state.waiting";
    default: return "dashboard.status.queued";
  }
}

function DashboardGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-[13px] font-medium leading-[18px] text-ink">{title}</h3>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {children}
      </div>
    </div>
  );
}

function DashCard({ icon: Icon, title, value, detail, onOpen }: {
  icon: typeof Zap;
  title: string;
  value: string;
  detail: string;
  onOpen?: () => void;
}) {
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[12px] font-medium leading-4 text-ink-secondary">
        <Icon size={13} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{title}</span>
      </span>
      <span className="mt-1 block text-[17px] font-semibold leading-6 text-ink">{value}</span>
      <span className="mt-0.5 block truncate text-[12px] leading-4 text-ink-secondary" title={detail}>{detail}</span>
    </>
  );
  const frame = "rounded-xl border border-hairline/60 bg-raised px-3 py-2.5 text-left";
  return onOpen ? (
    <button type="button" data-dashboard-card onClick={onOpen} className={cn(frame, "hover:border-edge")}>{body}</button>
  ) : (
    <div data-dashboard-card className={frame}>{body}</div>
  );
}
