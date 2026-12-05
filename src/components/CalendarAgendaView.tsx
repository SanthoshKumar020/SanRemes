import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarDays, Check, Pause, RefreshCw, X } from "lucide-react";
import { t } from "@/lib/i18n";
import { agendaTimeLabel, fetchAgendaDay, recordAgendaOutcome, type AgendaDay, type AgendaOutcomeValue } from "@/lib/calendar-agenda";

const OUTCOME_ICONS = { done: Check, interrupted: Pause, cancelled: X } as const;

/** Today's agenda from Google Calendar, with what actually happened to
 * each event recorded beside it. The calendar stays read-only: outcomes
 * live on this computer only, never written back to the calendar. */
export function CalendarAgendaView() {
  const [day, setDay] = useState<AgendaDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const loadAbort = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    try {
      const next = await fetchAgendaDay();
      if (controller.signal.aborted) return;
      setDay(next);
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
    return () => {
      loadAbort.current?.abort();
    };
  }, [load]);

  const record = useCallback(async (eventId: string, outcome: AgendaOutcomeValue) => {
    setSaving(eventId);
    try {
      await recordAgendaOutcome(eventId, outcome);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving((current) => (current === eventId ? null : current));
    }
  }, [load]);

  return (
    <section aria-label={t("calendarAgenda.title")} data-testid="calendar-agenda" className="rounded-xl border border-hairline/60 bg-card px-3.5 py-3">
      <div className="flex items-center gap-2">
        <CalendarDays size={14} aria-hidden="true" className="shrink-0 text-ink-secondary" />
        <h2 className="text-[13px] font-medium leading-[18px] text-ink">{t("calendarAgenda.title")}</h2>
        <span className="text-[12px] leading-4 text-ink-secondary">{day ? t("calendarAgenda.subtitle", { date: day.date }) : t("calendarAgenda.subtitleUnknown")}</span>
        <button
          type="button"
          onClick={() => void load()}
          className="ml-auto rounded-md p-1 text-ink-secondary hover:bg-raised hover:text-ink"
          title={t("calendarAgenda.reload")}
          aria-label={t("calendarAgenda.reload")}
        >
          <RefreshCw size={14} />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[12px] leading-4 text-danger">{t("calendarAgenda.error", { message: error })}</p>
      )}
      {!day && !error && <p className="mt-2 text-[12px] leading-4 text-ink-secondary">{t("calendarAgenda.loading")}</p>}
      {day && day.events.length === 0 && (
        <p className="mt-2 text-[12px] leading-4 text-ink-secondary">{t("calendarAgenda.empty")}</p>
      )}
      {day && day.events.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1.5">
          {day.events.map((event) => {
            const OutcomeIcon = event.outcome ? OUTCOME_ICONS[event.outcome] : null;
            return (
              <li key={event.id} className="flex min-w-0 items-center gap-2 rounded-lg bg-raised px-2.5 py-2">
                <span className="min-w-0 flex-1 truncate text-[12px] leading-4">
                  <span className="font-medium text-ink">{event.title}</span>
                  <span className="text-ink-secondary">{` · ${agendaTimeLabel(event)}`}</span>
                  {event.outcome && OutcomeIcon && (
                    <span className="ms-1 inline-flex items-center gap-0.5 text-ink-secondary">
                      <OutcomeIcon size={12} aria-hidden="true" />
                      {t(`calendarAgenda.outcome.${event.outcome}`)}
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 gap-1" role="group" aria-label={t("calendarAgenda.markLabel", { title: event.title })}>
                  {(["done", "interrupted", "cancelled"] as const).map((outcome) => {
                    const Icon = OUTCOME_ICONS[outcome];
                    const active = event.outcome === outcome;
                    return (
                      <button
                        key={outcome}
                        type="button"
                        disabled={saving === event.id}
                        aria-pressed={active}
                        onClick={() => void record(event.id, outcome)}
                        className="ui-button ui-button-sm"
                        title={t(`calendarAgenda.outcome.${outcome}`)}
                        aria-label={t(`calendarAgenda.mark.${outcome}`, { title: event.title })}
                      >
                        <Icon size={14} aria-hidden="true" />
                        {t(`calendarAgenda.outcome.${outcome}`)}
                      </button>
                    );
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
