import { useCallback, useEffect, useState } from "react";
import type { StandupDigest, StandupRecord } from "../../../shared/company-cockpit.ts";
import { approveStandup, listStandups, scheduleStandup } from "@/lib/company-ui-client";

/** The async standup: a written digest per department — Yesterday, Today,
 * Blocked — generated from department state, reviewed by the founder in
 * under a minute. No room to join, no live meeting needed. Approving the
 * plan is the only required action. */
export function CompanyStandup({ companyId }: { companyId: string }) {
  const [today, setToday] = useState<StandupDigest | null>(null);
  const [records, setRecords] = useState<StandupRecord[]>([]);
  const [nextAt, setNextAt] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await listStandups(companyId);
      setToday(result.today);
      setRecords(result.standups);
      setNextAt(result.nextStandupAt);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the standup.");
      setToday(null);
    }
  }, [companyId]);
  useEffect(() => { void load(); }, [load]);

  const todaysRecord = records.find((entry) => entry.date === today?.date);
  const approve = async () => {
    if (!todaysRecord) return;
    setBusy(todaysRecord.id);
    setError("");
    try {
      await approveStandup(companyId, todaysRecord.id);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not approve the standup.");
    } finally {
      setBusy("");
    }
  };
  const schedule = async () => {
    setBusy("schedule");
    setError("");
    try {
      await scheduleStandup(companyId);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not schedule the standup.");
    } finally {
      setBusy("");
    }
  };

  if (today === null) {
    return (
      <section aria-label="Standup">
        <p className="text-[13px] leading-[18px] text-ink-tertiary">{error || "Loading the standup…"}</p>
        {error && <button type="button" className="ui-button ui-button-sm mt-2 touch:min-h-10" onClick={() => void load()}>Try again</button>}
      </section>
    );
  }
  return (
    <section aria-label="Standup" className="mx-auto flex w-full max-w-[720px] flex-col gap-4">
      <header>
        <h2 className="text-[17px] font-semibold leading-6 text-ink">Standup — {today.date}</h2>
        <p className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">
          Written from each department&apos;s board. Review it, approve today&apos;s plan, move on — under a minute.
        </p>
        {nextAt && (
          <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">
            Next digest {new Date(nextAt).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}
          </p>
        )}
      </header>
      {error && <p role="alert" className="text-[12px] leading-4 text-danger">{error}</p>}
      {today.recurringBlockers.length > 0 && (
        <p role="alert" className="rounded-xl border border-danger/40 bg-danger/5 px-3 py-2 text-[13px] leading-[18px] text-danger">
          Blocked 3 days running: {today.recurringBlockers.join("; ")} — escalate or drop it?
        </p>
      )}
      {today.sections.map((section) => (
        <article key={section.departmentId} className="rounded-xl border border-hairline bg-card px-3 py-2">
          <h3 className="text-[13px] font-medium leading-[18px] text-ink">{section.departmentName} <span className="font-normal text-ink-tertiary">· Lead: {section.lead}</span></h3>
          <dl className="mt-2 flex flex-col gap-1.5 text-[13px] leading-[18px]">
            <div>
              <dt className="text-[12px] font-medium leading-4 text-ink-tertiary">Yesterday</dt>
              {section.yesterday.map((line) => <dd key={line} className="text-ink-secondary">• {line}</dd>)}
            </div>
            <div>
              <dt className="text-[12px] font-medium leading-4 text-ink-tertiary">Today</dt>
              {section.today.map((line) => <dd key={line} className="text-ink-secondary">• {line}</dd>)}
            </div>
            <div>
              <dt className="text-[12px] font-medium leading-4 text-ink-tertiary">Blocked</dt>
              {section.blocked.map((line) => <dd key={line} className="text-ink-secondary">• {line}</dd>)}
            </div>
            {section.needsYou.length > 0 && (
              <div>
                <dt className="text-[12px] font-medium leading-4 text-ink-tertiary">Needs you</dt>
                {section.needsYou.map((line) => <dd key={line} className="text-ink-secondary">• {line}</dd>)}
              </div>
            )}
          </dl>
        </article>
      ))}
      <div className="flex flex-wrap gap-2">
        {todaysRecord ? (
          todaysRecord.status === "approved" ? (
            <p className="text-[13px] leading-[18px] text-success">Today&apos;s plan approved.</p>
          ) : (
            <button type="button" disabled={busy === todaysRecord.id} onClick={() => void approve()}
              className="ui-button ui-button-primary touch:min-h-10 disabled:opacity-50">
              {busy === todaysRecord.id ? "Approving…" : "Approve today's plan"}
            </button>
          )
        ) : (
          <button type="button" disabled={busy === "schedule"} onClick={() => void schedule()}
            className="ui-button ui-button-primary touch:min-h-10 disabled:opacity-50">
            Schedule tomorrow&apos;s standup
          </button>
        )}
      </div>
      {records.length > 0 && (
        <div aria-label="Past standups">
          <h3 className="text-[11px] font-medium uppercase leading-4 tracking-wide text-ink-tertiary">Past standups</h3>
          <ul className="mt-2 flex flex-col gap-1">
            {records.map((record) => (
              <li key={record.id} className="text-[13px] leading-[18px] text-ink-secondary">
                {record.date} · {record.status === "approved" ? "Approved ✓" : record.status === "ready" ? "Ready to review" : `Scheduled ${new Date(record.scheduledFor).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
