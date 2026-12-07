import { useMemo } from "react";
import { Gauge } from "lucide-react";

import { t } from "@/lib/i18n";
import { formatTokens, formatUsd } from "@/lib/usage";
import { summarizeUsage } from "@/lib/usage-insights";
import { useStore } from "@/state/store";

/** A readable summary of the usage the app already tracks: totals, per bot and per day, with costs only where reported. */
export function UsageInsights() {
  const { state, dispatch } = useStore();
  const summary = useMemo(() => summarizeUsage(state.bots.filter((bot) => !bot.hidden)), [state.bots]);
  const maxDayTokens = Math.max(0, ...summary.perDay.map((row) => row.input + row.output));

  return (
    <section aria-label={t("growth.usage.title")} className="flex flex-col gap-3">
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("growth.usage.title")}</h2>
      <p className="text-[13px] leading-[18px] text-ink-secondary">{t("growth.usage.body")}</p>
      {summary.tasks === 0 ? (
        <p className="text-[13px] leading-[18px] text-ink-secondary">{t("growth.usage.empty")}</p>
      ) : (
        <>
          <p className="text-[13px] leading-[18px] text-ink">
            {summary.tasks === 1 ? t("growth.usage.runsOne") : t("growth.usage.runsMany", { count: summary.tasks })}
            {` · ${summary.turns === 1 ? t("growth.usage.turnsOne") : t("growth.usage.turnsMany", { count: summary.turns })}`}
            {` · ${formatTokens(summary.input + summary.output)}`}
            {summary.tokensSaved > 0 ? ` · ${t("growth.usage.compressionSaved", { tokens: formatTokens(summary.tokensSaved) })}` : ""}
            {summary.costUsd === null ? ` · ${t("growth.usage.noCost")}` : ` · ${formatUsd(summary.costUsd)}`}
          </p>
          {summary.latest && (
            <p className="text-[13px] leading-[18px] text-ink-secondary">
              {t("growth.usage.latestRun")}
              {` · `}
              <span dir="auto" className="font-medium text-ink">{summary.latest.botName}</span>
              {` · ${formatTokens(summary.latest.input + summary.latest.output)}`}
              {summary.latest.costUsd === null ? "" : ` · ${formatUsd(summary.latest.costUsd)}`}
              {` · ${summary.latest.turns === 1 ? t("growth.usage.turnsOne") : t("growth.usage.turnsMany", { count: summary.latest.turns })}`}
            </p>
          )}
          <h3 className="text-[12px] font-medium leading-4 text-ink-tertiary">{t("growth.usage.byBot")}</h3>
          <ul className="flex flex-col gap-1">
            {summary.perBot.slice(0, 5).map((row) => (
              <li key={row.botId} className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] leading-[18px]">
                <span dir="auto" className="min-w-0 truncate font-medium text-ink">{row.name}</span>
                <span className="text-ink-secondary">
                  {formatTokens(row.input + row.output)}
                  {row.costUsd === null ? "" : ` · ${formatUsd(row.costUsd)}`}
                  {` · ${row.turns === 1 ? t("growth.usage.turnsOne") : t("growth.usage.turnsMany", { count: row.turns })}`}
                </span>
              </li>
            ))}
          </ul>
          {summary.perDay.length > 0 && (
            <>
              <h3 className="text-[12px] font-medium leading-4 text-ink-tertiary">{t("growth.usage.byDay")}</h3>
              <ul className="flex flex-col gap-1">
                {summary.perDay.map((row) => (
                  <li key={row.day} className="flex items-center gap-2 text-[13px] leading-[18px]">
                    <span className="w-24 shrink-0 text-ink-secondary">{row.day}</span>
                    <span className="h-2 min-w-0 flex-1 rounded-full bg-ink/[0.08]" aria-hidden="true">
                      <span className="block h-2 rounded-full bg-ink/40"
                        style={{ width: `${maxDayTokens > 0 ? Math.max(2, Math.round(((row.input + row.output) / maxDayTokens) * 100)) : 0}%` }} />
                    </span>
                    <span className="shrink-0 text-ink-secondary">
                      {formatTokens(row.input + row.output)}
                      {row.costUsd === null ? "" : ` · ${formatUsd(row.costUsd)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      <div>
        <button type="button" className="ui-button touch:min-h-10"
          onClick={() => dispatch({ type: "toggleAppSettings", open: true, section: "data" })}>
          <Gauge size={16} aria-hidden="true" />
          {t("growth.usage.details")}
        </button>
      </div>
    </section>
  );
}
