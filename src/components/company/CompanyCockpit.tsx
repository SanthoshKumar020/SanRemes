import { useCallback, useEffect, useState } from "react";
import type { CompanyCockpit } from "../../../shared/company-cockpit.ts";
import { getCompanyCockpit } from "@/lib/company-ui-client";

const STATUS_DOT: Record<string, string> = { doing: "bg-success", done: "bg-ink-tertiary", blocked: "bg-danger" };

const timeOfDay = (): string => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
};

/** The Executive Cockpit: one row per active department, a Needs-your-decision
 * strip on top, My Day, top goal, latest deployments, and Risks & Watchlist.
 * It reads from departments, the inbox, deployments, and meetings — nothing
 * is entered here, and a KPI with no real figure shows no figure. */
export function CompanyCockpit({ companyId, onOpenInbox, onSelectDepartment }: {
  companyId: string;
  onOpenInbox?: () => void;
  onSelectDepartment?: (departmentId: string) => void;
}) {
  const [cockpit, setCockpit] = useState<CompanyCockpit | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setCockpit(await getCompanyCockpit(companyId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the cockpit.");
      setCockpit(null);
    }
  }, [companyId]);
  useEffect(() => { void load(); }, [load]);

  if (cockpit === null) {
    return (
      <section aria-label="Company cockpit">
        <p className="text-[13px] leading-[18px] text-ink-tertiary">{error || "Loading the cockpit…"}</p>
        {error && <button type="button" className="ui-button ui-button-sm mt-2 touch:min-h-10" onClick={() => void load()}>Try again</button>}
      </section>
    );
  }
  return <CompanyCockpitView cockpit={cockpit} onOpenInbox={onOpenInbox} onSelectDepartment={onSelectDepartment} />;
}

/** The cockpit as pure markup over already-loaded data, so its counts and
 * its "no figure yet" KPI cells are checkable without a server. */
export function CompanyCockpitView({ cockpit, onOpenInbox, onSelectDepartment }: {
  cockpit: CompanyCockpit;
  onOpenInbox?: () => void;
  onSelectDepartment?: (departmentId: string) => void;
}) {
  const needs = cockpit.needsYou;
  const needsTotal = needs.approvals + needs.blocked + needs.openToolRequests + needs.unroutedMessages;
  return (
    <section aria-label="Company cockpit" className="flex flex-col gap-4">
      <header>
        <h2 className="text-[17px] font-semibold leading-6 text-ink">{timeOfDay()}, {cockpit.companyName}.</h2>
        <p className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{cockpit.mission}</p>
        {cockpit.fieldLabel && <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">{cockpit.fieldLabel}</p>}
      </header>

      <div className="rounded-xl border border-hairline bg-card px-3 py-2" role="status">
        {needsTotal === 0 ? (
          <p className="text-[13px] leading-[18px] text-ink-secondary">Nothing needs you right now.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium leading-[18px] text-ink">Needs you —</span>
            <span className="text-[13px] leading-[18px] text-ink-secondary">
              Approvals ({needs.approvals}) · Blocked ({needs.blocked}) · Tool requests ({needs.openToolRequests}) · Unrouted ({needs.unroutedMessages})
            </span>
            {onOpenInbox && (
              <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={onOpenInbox}>Review in Inbox</button>
            )}
          </div>
        )}
      </div>

      <div aria-label="Today">
        <h3 className="text-[11px] font-medium uppercase leading-4 tracking-wide text-ink-tertiary">Today</h3>
        <ul className="mt-2 flex flex-col gap-1 text-[13px] leading-[18px] text-ink-secondary">
          <li>
            {cockpit.nextStandupAt
              ? `Standup digest due ${new Date(cockpit.nextStandupAt).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}`
              : "No standup scheduled yet."}
          </li>
          <li>{cockpit.meetingsRecorded === 0 ? "No meetings recorded." : `${cockpit.meetingsRecorded} meeting${cockpit.meetingsRecorded === 1 ? "" : "s"} recorded.`}</li>
          {cockpit.firstGoal && <li>First goal: {cockpit.firstGoal}{cockpit.firstGoalDueAt ? ` — due ${new Date(cockpit.firstGoalDueAt).toLocaleDateString()}` : ""}</li>}
        </ul>
      </div>

      <div aria-label="Field numbers">
        <h3 className="text-[11px] font-medium uppercase leading-4 tracking-wide text-ink-tertiary">Numbers</h3>
        <ul className="mt-2 flex flex-wrap gap-2">
          {cockpit.kpis.map((kpi) => (
            <li key={kpi.label} className="rounded-xl border border-hairline bg-card px-3 py-2">
              <span className="block text-[12px] leading-4 text-ink-tertiary">{kpi.label}</span>
              <span className="block text-[15px] font-medium leading-[22px] text-ink">{kpi.value ?? "—"}</span>
              <span className="block text-[12px] leading-4 text-ink-tertiary">{kpi.hint} · No data yet</span>
            </li>
          ))}
        </ul>
      </div>

      <div aria-label="Departments">
        <h3 className="text-[11px] font-medium uppercase leading-4 tracking-wide text-ink-tertiary">Departments</h3>
        {cockpit.departments.length === 0 ? (
          <p className="mt-2 text-[13px] leading-[18px] text-ink-secondary">No departments yet. Found the company from a field pack to seed them.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {cockpit.departments.map((dept) => (
              <li key={dept.id}>
                <button type="button" onClick={() => onSelectDepartment?.(dept.id)}
                  className="w-full rounded-xl border border-hairline bg-card px-3 py-2 text-left hover:bg-ink/[0.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${STATUS_DOT[dept.status] ?? "bg-ink-tertiary"}`} />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-[18px] text-ink">{dept.name}</span>
                    <span className="shrink-0 text-[12px] leading-4 text-ink-secondary">
                      Doing {dept.doing} · Done {dept.done} · Blocked {dept.blocked}
                    </span>
                  </span>
                  <span className="mt-1 block text-[12px] leading-4 text-ink-secondary">{dept.goal}</span>
                  {dept.goalProgress === null ? (
                    <span className="mt-1 block text-[12px] leading-4 text-ink-tertiary">No handoffs yet — goal progress appears once work moves.</span>
                  ) : (
                    <span className="mt-1.5 flex items-center gap-2">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/[0.08]" aria-hidden="true">
                        <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(dept.goalProgress * 100)}%` }} />
                      </span>
                      <span className="shrink-0 text-[12px] leading-4 text-ink-secondary">{Math.round(dept.goalProgress * 100)}% of handoffs done</span>
                    </span>
                  )}
                  {dept.latest && <span className="mt-1 block truncate text-[12px] leading-4 text-ink-tertiary">Latest: {dept.latest}</span>}
                  {dept.kpiLabels.length > 0 && <span className="mt-0.5 block text-[12px] leading-4 text-ink-tertiary">{dept.kpiLabels.join(" · ")}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {cockpit.deployments.length > 0 && (
        <div aria-label="Latest deployments">
          <h3 className="text-[11px] font-medium uppercase leading-4 tracking-wide text-ink-tertiary">Latest deployments</h3>
          <ul className="mt-2 flex flex-col gap-1">
            {cockpit.deployments.map((entry) => (
              <li key={entry.url} className="text-[13px] leading-[18px] text-ink-secondary">
                {entry.projectName} · {entry.status} · <span className="truncate font-mono text-[12px]">{entry.url}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {cockpit.risks.length > 0 && (
        <div aria-label="Risks and watchlist">
          <h3 className="text-[11px] font-medium uppercase leading-4 tracking-wide text-ink-tertiary">Risks &amp; Watchlist</h3>
          <ul className="mt-2 flex flex-col gap-1">
            {cockpit.risks.map((risk) => (
              <li key={risk} className="text-[13px] leading-[18px] text-ink-secondary">⚠ {risk}</li>
            ))}
          </ul>
        </div>
      )}
      {cockpit.watches.length > 0 && (
        <p className="text-[12px] leading-4 text-ink-tertiary">Watching for: {cockpit.watches.join(" · ")}</p>
      )}
    </section>
  );
}
