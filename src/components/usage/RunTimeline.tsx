import { ArrowRight, X } from "lucide-react";
import { t } from "@/lib/i18n";
import { formatCost, formatDuration } from "@/lib/usage-trace";
import { formatTokens } from "@/lib/usage";
import type { TraceDetail, TraceStatus, TraceTurn } from "../../../shared/usage-trace";
import { StatStrip, totalsStats } from "./TraceWaterfall";

export interface TimelineEvent {
  id: string;
  botId: string;
  botName: string;
  model: string;
  startedAt: number;
  endedAt?: number;
  timed: boolean;
  running?: boolean;
  status: TraceStatus;
  costUsd: number | null;
  tokens: number;
  /** The bot this turn picked the work up from, when it changed hands. */
  handoffFrom?: string;
}

/** One run as its turns in order, with the handoffs between them: a turn starts a new leg when another bot takes
 * over from the turn before it. */
export function timelineEvents(turns: readonly TraceTurn[]): TimelineEvent[] {
  const ordered = [...turns].sort((a, b) => a.startedAt - b.startedAt);
  return ordered.map((turn, index) => {
    const previous = ordered[index - 1];
    return {
      id: turn.id,
      botId: turn.botId,
      botName: turn.botName,
      model: turn.model,
      startedAt: turn.startedAt,
      endedAt: turn.endedAt,
      timed: turn.timed,
      running: turn.running,
      status: turn.status,
      costUsd: turn.costUsd,
      tokens: turn.tokens.input + turn.tokens.cachedInput + turn.tokens.output,
      ...(previous && previous.botId !== turn.botId ? { handoffFrom: previous.botName } : {}),
    };
  });
}

function eventTime(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** A run as a timeline: each turn in order with its time, its bot, and the handoffs between bots. */
export function RunTimeline({ detail }: { detail: TraceDetail }) {
  const events = timelineEvents(detail.turns);
  return (
    <section className="overflow-hidden rounded-2xl border border-hairline/50 bg-card" data-testid="run-timeline" aria-label={t("clarity.timeline.timeline")}>
      <StatStrip items={totalsStats(detail.root, t("trace.stat.duration"))} />
      {events.length === 0 ? (
        <p className="border-t border-hairline/40 px-5 py-4 text-[13px] text-ink-secondary">{t("clarity.timeline.empty")}</p>
      ) : (
        <ol className="border-t border-hairline/40 py-1.5">
          {events.map((event) => (
            <li key={event.id}>
              {event.handoffFrom && (
                <div className="flex items-center gap-2 px-5 py-1.5 text-[12px] text-ink-secondary">
                  <ArrowRight size={13} className="shrink-0 text-accent rtl:-scale-x-100" aria-hidden="true" />
                  <span>{t("clarity.timeline.handoff", { from: event.handoffFrom, to: event.botName })}</span>
                </div>
              )}
              <div className="flex items-center gap-3 px-5 py-2.5 hover:bg-raised/40">
                <span className="w-16 shrink-0 text-[12px] tabular-nums text-ink-tertiary">{eventTime(event.startedAt)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium text-ink">{event.botName}</span>
                  <span className="block truncate text-[12px] text-ink-tertiary">{event.model}</span>
                </span>
                {event.status === "error" && <X size={13} className="shrink-0 text-danger" aria-label={t("trace.failed")} />}
                {event.running && <span className="shrink-0 text-[12px] font-medium text-accent">{t("trace.live")}</span>}
                <span className="shrink-0 text-[13px] tabular-nums text-ink-secondary">
                  {event.timed && event.endedAt !== undefined ? formatDuration(event.endedAt - event.startedAt) : t("trace.notTimed")}
                </span>
                <span className="w-16 shrink-0 text-right text-[13px] tabular-nums text-ink">
                  {formatCost(event.costUsd)}{" · "}{formatTokens(event.tokens)}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
