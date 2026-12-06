/** Run journals: every recorded routine or agent run, step by step. A journal
 * opens to its steps; stepping through them shows each tool call, its input
 * and output, how long it took and whether it ran. Replay re-runs the
 * recorded steps in the run's own conversation, and the comparison under it
 * says what matched and what did not. */
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, History, Play, RefreshCw, Trash2 } from "lucide-react";

import { deleteRunJournal, getRunJournal, listRunJournals, recordRunJournal, replayRunJournal } from "@/lib/run-journals";
import { t } from "@/lib/i18n";
import { niceDate, niceTime } from "@/lib/schedule-label";
import { cn } from "@/lib/cn";
import type { RunJournal, RunJournalListRow, RunJournalStep } from "../../shared/run-journals";

function formatMs(ms: number): string {
  if (ms < 1_000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1_000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1_000);
  return `${minutes}m ${seconds}s`;
}

function whenLabel(iso: string): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return iso;
  return `${niceDate(at)} · ${niceTime(at)}`;
}

const outcomeClass = (outcome: RunJournal["outcome"] | RunJournalStep["outcome"]): string =>
  outcome === "failed" ? "text-danger" : outcome === "partial" || outcome === "denied" || outcome === "running" ? "text-warning" : "text-ink-secondary";

const kindLabel = (kind: RunJournalStep["kind"]): string =>
  kind === "read" ? t("runJournals.kind.read") : kind === "local" ? t("runJournals.kind.local") : t("runJournals.kind.external");

export function RunJournalsPanel() {
  const [rows, setRows] = useState<RunJournalListRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [journal, setJournal] = useState<RunJournal | null>(null);
  const [stepIndex, setStepIndex] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await listRunJournals());
    } catch {
      setError(t("runJournals.loadError"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const open = useCallback(async (id: string) => {
    setActionError(null);
    setBusyId(id);
    try {
      const opened = await getRunJournal(id);
      setJournal(opened);
      setStepIndex(0);
    } catch {
      setActionError(t("runJournals.loadError"));
    } finally {
      setBusyId(null);
    }
  }, []);

  const record = useCallback(async (row: RunJournalListRow) => {
    if (row.recorded || !row.runId) return;
    setActionError(null);
    setBusyId(row.id);
    try {
      const recorded = await recordRunJournal(row.runId);
      setRows((current) => current?.map((candidate) => candidate.id === row.id ? {
        id: recorded.id, source: recorded.source, botId: recorded.botId, ...(recorded.botName ? { botName: recorded.botName } : {}),
        threadId: recorded.threadId, title: recorded.title, ...(recorded.runId ? { runId: recorded.runId } : {}),
        ...(recorded.routineId ? { routineId: recorded.routineId } : {}), startedAt: recorded.startedAt,
        ...(recorded.endedAt ? { endedAt: recorded.endedAt } : {}), outcome: recorded.outcome,
        ...(recorded.partial ? { partial: true } : {}), stepCount: recorded.steps.length, recordedAt: recorded.recordedAt, recorded: true as const,
      } : candidate) ?? null);
    } catch {
      setActionError(t("runJournals.recordError"));
    } finally {
      setBusyId(null);
    }
  }, []);

  const replay = useCallback(async (current: RunJournal) => {
    setActionError(null);
    setBusyId(current.id);
    try {
      const started = await replayRunJournal(current.id);
      setJournal(started);
    } catch {
      setActionError(t("runJournals.replayError"));
    } finally {
      setBusyId(null);
    }
  }, []);

  const remove = useCallback(async (current: RunJournal) => {
    if (!window.confirm(t("runJournals.deleteConfirm"))) return;
    setActionError(null);
    setBusyId(current.id);
    try {
      await deleteRunJournal(current.id);
      setJournal(null);
      setRows((rowsNow) => rowsNow?.filter((row) => row.id !== current.id) ?? null);
    } catch {
      setActionError(t("runJournals.loadError"));
    } finally {
      setBusyId(null);
    }
  }, []);

  const refreshJournal = useCallback(async (current: RunJournal) => {
    setActionError(null);
    setBusyId(current.id);
    try {
      setJournal(await getRunJournal(current.id));
    } catch {
      setActionError(t("runJournals.loadError"));
    } finally {
      setBusyId(null);
    }
  }, []);

  if (loading) {
    return <div className="mx-auto w-full max-w-3xl p-4 sm:p-6"><p className="py-16 text-center text-[14px] text-ink-secondary">{t("runJournals.loading")}</p></div>;
  }

  if (error || !rows) {
    return (
      <div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
        <div role="alert" className="rounded-lg bg-danger/10 p-3 text-[12px] leading-relaxed text-danger">{error ?? t("runJournals.loadError")}</div>
        <button type="button" onClick={() => void load()} className="mt-3 text-[14px] text-accent-text underline-offset-2 hover:underline">{t("runJournals.retry")}</button>
      </div>
    );
  }

  if (journal) {
    const step = journal.steps[stepIndex] ?? null;
    const diff = journal.replay?.diff;
    const replaying = journal.replay?.status === "running";
    return (
      <div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
        <button type="button" onClick={() => setJournal(null)} className="flex items-center gap-1.5 text-[13px] text-accent-text hover:underline"><ArrowLeft size={14} aria-hidden="true" />{t("runJournals.back")}</button>
        <h2 className="mt-3 text-[17px] font-semibold text-ink">{journal.title}</h2>
        <p className="mt-0.5 text-[13px] text-ink-secondary">
          {journal.botName ? `${journal.botName} · ` : ""}{whenLabel(journal.startedAt)}
          {journal.endedAt ? ` — ${niceTime(Date.parse(journal.endedAt))}` : ""}
        </p>
        <p className="mt-1 text-[13px]">
          <span className={cn("font-medium", outcomeClass(journal.outcome))}>{t(`runJournals.outcome.${journal.outcome}`)}</span>
          <span className="text-ink-secondary"> · {t("runJournals.steps", { count: journal.steps.length })}</span>
          {journal.usage && <span className="text-ink-secondary"> · {t("runJournals.usage", { input: journal.usage.input, output: journal.usage.output })}</span>}
          {journal.usage && <span className="text-ink-secondary"> · {journal.usage.costUsd === null ? t("runJournals.costUnknown") : t("runJournals.cost", { cost: `$${journal.usage.costUsd.toFixed(2)}` })}</span>}
        </p>
        {journal.partial && <p role="note" className="mt-2 rounded-lg bg-warning/10 p-3 text-[12px] leading-relaxed text-warning">{t("runJournals.partial")}</p>}
        {journal.error && <p className="mt-2 text-[13px] text-danger">{journal.error}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" disabled={busyId === journal.id || replaying} onClick={() => void replay(journal)} className="flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-[13px] font-semibold text-accent-ink hover:brightness-110 disabled:opacity-50">
            <Play size={15} aria-hidden="true" />{replaying ? t("runJournals.replaying") : t("runJournals.replay")}
          </button>
          <button type="button" disabled={busyId === journal.id} onClick={() => void refreshJournal(journal)} className="flex items-center gap-1.5 rounded-lg border border-hairline/50 px-3 py-2 text-[13px] text-ink hover:bg-raised disabled:opacity-50">
            <RefreshCw size={14} aria-hidden="true" />{t("runJournals.refresh")}
          </button>
          <button type="button" disabled={busyId === journal.id} onClick={() => void remove(journal)} className="flex items-center gap-1.5 rounded-lg border border-hairline/50 px-3 py-2 text-[13px] text-danger hover:bg-raised disabled:opacity-50">
            <Trash2 size={14} aria-hidden="true" />{t("runJournals.delete")}
          </button>
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-ink-secondary">{t("runJournals.replayNote")}</p>
        {actionError && <p role="alert" className="mt-2 text-[12px] text-danger">{actionError}</p>}
        {diff && (
          <section aria-label={t("runJournals.diff.title")} className="mt-4 rounded-2xl border border-hairline/40 bg-card p-4">
            <h3 className="text-[14px] font-semibold text-ink">{t("runJournals.diff.title")}</h3>
            <p className="mt-1 text-[13px] text-ink-secondary">{t("runJournals.diff.matched", { matched: diff.matched, total: diff.stepsCompared })}</p>
            {diff.missing.length === 0 && diff.added.length === 0 && diff.changed.length === 0
              ? <p className="mt-1 text-[13px] text-ink">{t("runJournals.diff.none")}</p>
              : (
                <ul className="mt-2 space-y-1 text-[13px] text-ink">
                  {diff.missing.map((entry) => <li key={`missing-${entry.index}`}>{t("runJournals.diff.missing", { tools: `${entry.index + 1}. ${entry.tool}` })}</li>)}
                  {diff.added.map((entry) => <li key={`added-${entry.index}`}>{t("runJournals.diff.added", { tools: `${entry.index + 1}. ${entry.tool}` })}</li>)}
                  {diff.changed.map((entry) => <li key={`changed-${entry.index}`}>{t("runJournals.diff.changed", { details: `${entry.index + 1}. ${entry.detail}` })}</li>)}
                </ul>
              )}
          </section>
        )}
        <section aria-label={t("runJournals.viewSteps")} className="mt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-semibold text-ink">{t("runJournals.viewSteps")}</h3>
            {journal.steps.length > 0 && (
              <div className="flex items-center gap-2 text-[13px] text-ink-secondary">
                <button type="button" disabled={stepIndex === 0} onClick={() => setStepIndex((index) => Math.max(0, index - 1))} aria-label={t("runJournals.previousStep")} className="rounded-md border border-hairline/50 p-1.5 hover:bg-raised disabled:opacity-40"><ChevronLeft size={15} aria-hidden="true" /></button>
                <span>{t("runJournals.stepOf", { current: stepIndex + 1, total: journal.steps.length })}</span>
                <button type="button" disabled={stepIndex >= journal.steps.length - 1} onClick={() => setStepIndex((index) => Math.min(journal.steps.length - 1, index + 1))} aria-label={t("runJournals.nextStep")} className="rounded-md border border-hairline/50 p-1.5 hover:bg-raised disabled:opacity-40"><ChevronRight size={15} aria-hidden="true" /></button>
              </div>
            )}
          </div>
          {journal.steps.length === 0 ? (
            <p className="mt-2 text-[13px] text-ink-secondary">{t("runJournals.noSteps")}</p>
          ) : (
            <>
              <ol className="mt-2 divide-y divide-hairline/30 overflow-hidden rounded-2xl border border-hairline/40 bg-card">
                {journal.steps.map((candidate, index) => (
                  <li key={candidate.index}>
                    <button type="button" onClick={() => setStepIndex(index)} aria-current={index === stepIndex} className={cn("flex w-full items-start gap-3 px-4 py-3 text-left", index === stepIndex && "bg-raised/60")}>
                      <span className="mt-0.5 w-6 shrink-0 text-right text-[12px] text-ink-secondary">{index + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium text-ink">{candidate.label}</span>
                        <span className="mt-0.5 block text-[12px] text-ink-secondary">{candidate.tool} · {kindLabel(candidate.kind)}</span>
                      </span>
                      <span className={cn("mt-0.5 shrink-0 text-[12px] font-medium", outcomeClass(candidate.outcome))}>{t(`runJournals.step.outcome.${candidate.outcome}`)}</span>
                    </button>
                  </li>
                ))}
              </ol>
              {step && (
                <div className="mt-3 rounded-2xl border border-hairline/40 bg-card p-4">
                  <h4 className="text-[14px] font-semibold text-ink">{step.label}</h4>
                  <p className="mt-0.5 text-[12px] text-ink-secondary">
                    {step.tool} · {kindLabel(step.kind)} · {whenLabel(step.at)}
                    {step.durationMs !== undefined ? ` · ${t("runJournals.duration", { duration: formatMs(step.durationMs) })}` : ""}
                    {step.tokens !== undefined ? ` · ${t("runJournals.tokens", { count: step.tokens })}` : ""}
                  </p>
                  {step.input && (
                    <div className="mt-3">
                      <h5 className="text-[12px] font-semibold text-ink-secondary">{t("runJournals.input")}</h5>
                      <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-raised/60 p-3 text-[12px] leading-relaxed text-ink">{step.input}</pre>
                    </div>
                  )}
                  {step.output && (
                    <div className="mt-3">
                      <h5 className="text-[12px] font-semibold text-ink-secondary">{t("runJournals.output")}</h5>
                      <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-raised/60 p-3 text-[12px] leading-relaxed text-ink">{step.output}</pre>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
      <div className="flex items-center gap-2">
        <History size={18} aria-hidden="true" className="text-ink-secondary" />
        <h2 className="text-[17px] font-semibold text-ink">{t("runJournals.title")}</h2>
        <button type="button" onClick={() => void load()} className="ml-auto flex items-center gap-1.5 rounded-lg border border-hairline/50 px-3 py-2 text-[13px] text-ink hover:bg-raised">
          <RefreshCw size={14} aria-hidden="true" />{t("runJournals.refresh")}
        </button>
      </div>
      <p className="mt-1 text-[13px] text-ink-secondary">{t("runJournals.description")}</p>
      {actionError && <p role="alert" className="mt-3 text-[12px] text-danger">{actionError}</p>}
      {rows.length === 0 ? (
        <p className="py-16 text-center text-[14px] text-ink-secondary">{t("runJournals.empty")}</p>
      ) : (
        <ul aria-label={t("runJournals.title")} className="mt-4 divide-y divide-hairline/30 overflow-hidden rounded-2xl border border-hairline/40 bg-card">
          {rows.map((row) => (
            <li key={row.id} className="flex items-start gap-3 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <button type="button" disabled={!row.recorded || busyId === row.id} onClick={() => void open(row.id)} className="block text-left text-[15px] font-medium leading-snug text-ink hover:text-accent-text disabled:hover:text-ink">
                  {row.title}
                </button>
                <div className="mt-0.5 text-[13px] text-ink-secondary">
                  {row.botName ? `${row.botName} · ` : ""}{whenLabel(row.startedAt)}
                </div>
                <div className="mt-0.5 text-[13px]">
                  <span className={cn("font-medium", outcomeClass(row.outcome))}>{t(`runJournals.outcome.${row.outcome}`)}</span>
                  {row.recorded
                    ? <span className="text-ink-secondary"> · {t("runJournals.steps", { count: row.stepCount })}</span>
                    : <span className="text-ink-secondary"> · {t("runJournals.notRecorded")}</span>}
                </div>
              </div>
              {!row.recorded && (
                <button type="button" disabled={busyId === row.id} onClick={() => void record(row)} className="relative z-10 mt-0.5 shrink-0 rounded-lg bg-accent px-3 py-1.5 text-[13px] font-semibold text-accent-ink hover:brightness-110 disabled:opacity-50">
                  {t("runJournals.record")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
