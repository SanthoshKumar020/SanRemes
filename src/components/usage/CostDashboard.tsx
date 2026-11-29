import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { activeLocale, documentLanguage, t } from "@/lib/i18n";
import { formatTokens } from "@/lib/usage";
import { formatCost } from "@/lib/usage-trace";
import { api } from "@/state/store";
import { usageGroupLabel, type UsageGroup } from "../UsageSection";

export interface CostSlice {
  key: string;
  label: string;
  costUsd: number;
  turns: number;
  tokens: number;
}

export interface CostDay {
  date: string;
  costUsd: number;
  turns: number;
}

export interface CostDashboardModel {
  totalCost: number;
  totalTurns: number;
  yesterday: CostDay | null;
  /** Yesterday's change against the day before, absent when the day before cost nothing. */
  yesterdayChange: number | null;
  topBot: CostSlice | null;
  topBotShare: number;
  /** The last 14 days with spend, oldest first. */
  days: CostDay[];
  bots: CostSlice[];
  systems: CostSlice[];
  channels: CostSlice[];
  /** At least one row carried a department, so the System split means something. */
  hasSystem: boolean;
}

const DAY_MS = 24 * 60 * 60_000;
const DAYS_SHOWN = 14;
const ROWS_SHOWN = 5;

const costOf = (group: UsageGroup): number => group.costUsd ?? 0;
const tokensOf = (group: UsageGroup): number => group.barTokens ?? group.input + group.output;
const sliceOf = (group: UsageGroup): CostSlice => ({
  key: group.key,
  label: group.label,
  costUsd: costOf(group),
  turns: group.turns,
  tokens: tokensOf(group),
});
const byCost = (a: CostSlice, b: CostSlice): number => b.costUsd - a.costUsd || b.tokens - a.tokens;
const percent = (share: number): string => (share > 0 && share < 0.01 ? "<1%" : `${Math.round(share * 100)}%`);

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The cost dashboard's view model from the four groupings the usage summary already serves: per day, per bot,
 * per department (a System), and per channel. Labels stay raw here; the component translates them. */
export function summarizeCostDashboard(
  input: { days: UsageGroup[]; bots: UsageGroup[]; departments: UsageGroup[]; channels: UsageGroup[] },
  today = new Date(),
): CostDashboardModel {
  const days = input.days
    .map((group) => ({ date: group.key.replace(/^day:/, ""), costUsd: costOf(group), turns: group.turns }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const yesterday = days.find((day) => day.date === dayKey(new Date(today.getTime() - DAY_MS))) ?? null;
  const dayBefore = days.find((day) => day.date === dayKey(new Date(today.getTime() - 2 * DAY_MS)));
  const bots = input.bots.map(sliceOf).sort(byCost);
  const totalCost = bots.reduce((sum, bot) => sum + bot.costUsd, 0);
  const totalTurns = bots.reduce((sum, bot) => sum + bot.turns, 0);
  const topBot = bots[0] ?? null;
  return {
    totalCost,
    totalTurns,
    yesterday,
    yesterdayChange: yesterday && dayBefore && dayBefore.costUsd > 0
      ? (yesterday.costUsd - dayBefore.costUsd) / dayBefore.costUsd
      : null,
    topBot,
    topBotShare: topBot && totalCost > 0 ? topBot.costUsd / totalCost : 0,
    days: days.slice(-DAYS_SHOWN),
    bots: bots.slice(0, ROWS_SHOWN),
    systems: input.departments.map(sliceOf).sort(byCost).slice(0, ROWS_SHOWN),
    channels: input.channels.map((group) => ({ ...sliceOf(group), label: group.key.replace(/^channel:/, "") })).sort(byCost),
    hasSystem: input.departments.some((group) => group.key !== "department:"),
  };
}

function channelLabel(channel: string): string {
  if (channel === "api") return t("clarity.cost.channelApi");
  if (channel === "desktop") return t("clarity.cost.channelDesktop");
  if (channel === "extension") return t("clarity.cost.channelExtension");
  return t("clarity.cost.channelUnknown");
}

function dayLabel(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(documentLanguage(activeLocale()), { month: "short", day: "numeric", timeZone: "UTC" });
}

/** One proportional bar row: a label, a bar against the largest value, and the cost. */
function CostRow({ label, costUsd, turns, max, sub }: { label: string; costUsd: number; turns: number; max: number; sub?: string }) {
  return (
    <li className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-[13px]">
      <span className="truncate text-ink" title={label}>{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-raised">
        <span className="block h-full rounded-full bg-accent/70" style={{ width: `${max > 0 ? Math.max(2, (costUsd / max) * 100) : 0}%` }} />
      </span>
      <span className="min-w-[4.5rem] text-right tabular-nums text-ink-secondary">
        {formatCost(costUsd)}
        {sub ?? ` · ${t("usage.page.turns", { count: String(turns) })}`}
      </span>
    </li>
  );
}

function CostList({ title, slices, labelOf }: {
  title: string;
  slices: CostSlice[];
  labelOf?: (slice: CostSlice) => string;
}) {
  const max = Math.max(...slices.map((slice) => slice.costUsd), 0);
  return (
    <div>
      <h4 className="mb-3 text-[12px] font-medium text-ink-secondary">{title}</h4>
      {slices.length === 0 ? (
        <p className="text-[13px] text-ink-secondary">{t("clarity.cost.noSpend")}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {slices.map((slice) => (
            <CostRow key={slice.key} label={labelOf ? labelOf(slice) : slice.label} costUsd={slice.costUsd} turns={slice.turns} max={max}
              sub={` · ${formatTokens(slice.tokens)}`} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** The cost dashboard: yesterday in plain words, then the spend per day, per bot, per System and per channel,
 * all from the usage rows the server already keeps. */
export function CostDashboard({ range, version }: { range: { from: string; to: string }; version: number }) {
  const [model, setModel] = useState<CostDashboardModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    const query = `from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`;
    void Promise.all(["day", "bot", "department", "channel"].map((groupBy) =>
      api<{ groups: UsageGroup[] }>(`/api/usage?${query}&groupBy=${groupBy}`)))
      .then(([days, bots, departments, channels]) => {
        if (current) {
          setModel(summarizeCostDashboard({
            days: days.groups,
            bots: bots.groups,
            departments: departments.groups,
            channels: channels.groups,
          }));
          setError(null);
        }
      })
      .catch((cause) => { if (current) setError(cause instanceof Error ? cause.message : String(cause)); });
    return () => { current = false; };
  }, [range.from, range.to, version]);

  return (
    <section className="rounded-2xl border border-hairline/50 bg-card p-5" aria-label={t("clarity.cost.title")} data-testid="cost-dashboard">
      <h3 className="text-[15px] font-medium text-ink">{t("clarity.cost.title")}</h3>
      <p className="mt-0.5 text-[13px] text-ink-secondary">{t("clarity.cost.subtitle")}</p>
      {!model ? (
        <p className="mt-4 flex items-center gap-2 text-[13px] text-ink-secondary">
          {error ? <span role="alert" className="text-danger">{error}</span> : <><Loader2 size={14} className="animate-spin" />{t("common.checking")}</>}
        </p>
      ) : model.totalTurns === 0 ? (
        <p className="mt-4 text-[13px] text-ink-secondary">{t("clarity.cost.noSpend")}</p>
      ) : (
        <div className="mt-4 flex flex-col gap-6">
          <div className="flex flex-col gap-0.5 text-[13px] leading-[18px] text-ink-secondary">
            {model.yesterday ? (
              <p className="text-ink">
                {t("clarity.cost.yesterday", { cost: formatCost(model.yesterday.costUsd), turns: String(model.yesterday.turns) })}
                {model.yesterdayChange !== null && (
                  <> {t(model.yesterdayChange >= 0 ? "clarity.cost.vsBeforeUp" : "clarity.cost.vsBeforeDown", { change: percent(Math.abs(model.yesterdayChange)) })}</>
                )}
              </p>
            ) : (
              <p>{t("clarity.cost.yesterdayNone")}</p>
            )}
            {model.topBot && model.totalCost > 0 && (
              <p>{t("clarity.cost.periodDriver", { bot: model.topBot.label, share: percent(model.topBotShare), total: formatCost(model.totalCost) })}</p>
            )}
          </div>
          <div>
            <h4 className="mb-3 text-[12px] font-medium text-ink-secondary">{t("clarity.cost.perDay")}</h4>
            <ul className="flex flex-col gap-2.5">
              {model.days.map((day) => (
                <CostRow key={day.date} label={dayLabel(day.date)} costUsd={day.costUsd} turns={day.turns}
                  max={Math.max(...model.days.map((item) => item.costUsd), 0)} />
              ))}
            </ul>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            <CostList title={t("clarity.cost.perBot")} slices={model.bots} />
            {model.hasSystem ? (
              <CostList title={t("clarity.cost.perSystem")} slices={model.systems}
                labelOf={(slice) => usageGroupLabel("department", slice)} />
            ) : (
              <div>
                <h4 className="mb-3 text-[12px] font-medium text-ink-secondary">{t("clarity.cost.perSystem")}</h4>
                <p className="text-[13px] text-ink-secondary">{t("clarity.cost.noSystem")}</p>
              </div>
            )}
          </div>
          <CostList title={t("clarity.cost.perChannel")} slices={model.channels} labelOf={(slice) => channelLabel(slice.label)} />
        </div>
      )}
    </section>
  );
}
