import { useCallback, useEffect, useRef, useState } from "react";
import { Coins, RefreshCw } from "lucide-react";
import { t } from "@/lib/i18n";
import { costDashboardOf, fetchTraceList, fetchUsageSummary, formatDuration, formatSpeed, sessionSpeed, type TraceListResponse, type UsageSummaryResponse } from "@/lib/token-cost";
import { formatTokens, formatUsd } from "@/lib/usage";

/** Live input/output tokens, session cost and token speed in one place:
 * this month's totals from the usage ledger, each session's own tokens and
 * cost from the traces, and speed over the timed work. Nothing here meters
 * anything new; a session with no timed duration shows no speed. */
export function TokenCostDashboard({ compact = false }: { compact?: boolean }) {
  const [summary, setSummary] = useState<UsageSummaryResponse | null>(null);
  const [traces, setTraces] = useState<TraceListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loadAbort = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    try {
      const [nextSummary, nextTraces] = await Promise.all([fetchUsageSummary(), fetchTraceList()]);
      if (controller.signal.aborted) return;
      setSummary(nextSummary);
      setTraces(nextTraces);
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
    const poll = setInterval(() => void load(), 30_000);
    return () => {
      clearInterval(poll);
      loadAbort.current?.abort();
    };
  }, [load]);

  const dashboard = summary && traces ? costDashboardOf(summary, traces) : null;
  const speed = dashboard ? formatSpeed(dashboard.speed) : null;

  return (
    <section aria-label={t("tokenCost.title")} data-testid="token-cost-dashboard" className="rounded-xl border border-hairline/60 bg-card px-3.5 py-3">
      <div className="flex items-center gap-2">
        <Coins size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
        <h2 className="text-[13px] font-medium leading-[18px] text-ink">{t("tokenCost.title")}</h2>
        <span className="text-[12px] leading-4 text-ink-secondary">{t("tokenCost.subtitle")}</span>
        <button
          type="button"
          onClick={() => void load()}
          className="ml-auto rounded-md p-1 text-ink-secondary hover:bg-raised hover:text-ink"
          title={t("tokenCost.reload")}
          aria-label={t("tokenCost.reload")}
        >
          <RefreshCw size={14} />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[12px] leading-4 text-danger">{t("tokenCost.error", { message: error })}</p>
      )}
      {!dashboard && !error && <p className="mt-2 text-[12px] leading-4 text-ink-secondary">{t("tokenCost.loading")}</p>}
      {dashboard && (
        <>
          <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div>
              <dt className="text-[11px] leading-4 text-ink-secondary">{t("tokenCost.input")}</dt>
              <dd className="text-[15px] font-semibold leading-6 text-ink">{formatTokens(dashboard.total.input)}</dd>
            </div>
            <div>
              <dt className="text-[11px] leading-4 text-ink-secondary">{t("tokenCost.output")}</dt>
              <dd className="text-[15px] font-semibold leading-6 text-ink">{formatTokens(dashboard.total.output)}</dd>
            </div>
            <div>
              <dt className="text-[11px] leading-4 text-ink-secondary">{t("tokenCost.cost")}</dt>
              <dd className="text-[15px] font-semibold leading-6 text-ink">
                {dashboard.total.costUsd === null ? t("tokenCost.unpriced") : formatUsd(dashboard.total.costUsd)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] leading-4 text-ink-secondary">{t("tokenCost.speed")}</dt>
              <dd className="text-[15px] font-semibold leading-6 text-ink">{speed ?? t("tokenCost.noSpeedOverall")}</dd>
            </div>
          </dl>
          <p className="mt-1 text-[12px] leading-4 text-ink-secondary">
            {t("tokenCost.turns", { count: dashboard.total.turns })}
            {dashboard.total.unpriced > 0 && ` · ${t("tokenCost.unpricedTurns", { count: dashboard.total.unpriced })}`}
          </p>
          {!compact && (
            dashboard.sessions.length === 0 ? (
              <p className="mt-2 text-[12px] leading-4 text-ink-secondary">{t("tokenCost.noSessions")}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1.5">
                {dashboard.sessions.map((session) => {
                  const sessionSpeedText = formatSpeed(sessionSpeed(session));
                  return (
                    <li key={session.id} className="flex min-w-0 items-center gap-2 rounded-lg bg-raised px-2.5 py-2">
                      <span className="min-w-0 flex-1 truncate text-[12px] leading-4">
                        <span className="font-medium text-ink">{session.title || t("tokenCost.untitledSession")}</span>
                        <span className="text-ink-secondary">
                          {` · ${formatTokens(session.tokens)} · ${session.costUsd === null ? t("tokenCost.unpriced") : formatUsd(session.costUsd)} · ${formatDuration(session.durationMs)}`}
                        </span>
                      </span>
                      <span className="shrink-0 text-[12px] leading-4 text-ink-secondary">{sessionSpeedText ?? t("tokenCost.noSpeed")}</span>
                    </li>
                  );
                })}
              </ul>
            )
          )}
        </>
      )}
    </section>
  );
}
