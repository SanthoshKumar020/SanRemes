import { useCallback, useEffect, useState } from "react";
import type { DepartmentRecord, DepartmentStatus } from "../../../shared/departments";
import { completeDepartmentHandoff, handOffDepartmentWork, listDepartments, setDepartmentStatus } from "@/lib/departments-client";

const STATUS_LABEL: Record<DepartmentStatus, string> = { doing: "Doing", done: "Done", blocked: "Blocked" };
const STATUS_STYLE: Record<DepartmentStatus, string> = {
  doing: "bg-accent/10 text-accent",
  done: "bg-success/10 text-success",
  blocked: "bg-danger/10 text-danger",
};

/** One department as a working team: its status, what it is working on now,
 * its staffed roles with their tools and checklists, and its handoffs. */
export function DepartmentsView({ companyId, focusDepartmentId }: { companyId: string; focusDepartmentId?: string | null }) {
  const [departments, setDepartments] = useState<DepartmentRecord[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [handoffFor, setHandoffFor] = useState<string | null>(null);
  const [handoffTo, setHandoffTo] = useState("");
  const [handoffTask, setHandoffTask] = useState("");
  const [handoffRole, setHandoffRole] = useState("");
  const [handoffChecked, setHandoffChecked] = useState<string[]>([]);
  const [handoffError, setHandoffError] = useState("");

  const load = useCallback(async () => {
    try {
      setDepartments(await listDepartments(companyId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the departments.");
      setDepartments([]);
    }
  }, [companyId]);
  useEffect(() => { void load(); }, [load]);

  const changeStatus = async (dept: DepartmentRecord, status: DepartmentStatus) => {
    setBusy(dept.id);
    setError("");
    try {
      const updated = await setDepartmentStatus(companyId, dept.id, { status });
      setDepartments((prev) => prev?.map((entry) => (entry.id === dept.id ? updated : entry)) ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change the status.");
    } finally {
      setBusy("");
    }
  };

  const submitHandoff = async (dept: DepartmentRecord) => {
    if (!handoffTo || !handoffTask.trim()) {
      setHandoffError("Pick a department and say what the work is.");
      return;
    }
    setBusy(dept.id);
    setHandoffError("");
    try {
      await handOffDepartmentWork(companyId, dept.id, {
        toDepartmentId: handoffTo,
        task: handoffTask.trim(),
        ...(handoffRole ? { role: handoffRole, checklistDone: handoffChecked } : {}),
      });
      setHandoffFor(null);
      setHandoffTo("");
      setHandoffTask("");
      setHandoffRole("");
      setHandoffChecked([]);
      await load();
    } catch (cause) {
      setHandoffError(cause instanceof Error ? cause.message : "Could not hand off the work.");
    } finally {
      setBusy("");
    }
  };

  const markDone = async (dept: DepartmentRecord, handoffId: string) => {
    setBusy(`${dept.id}:${handoffId}`);
    try {
      await completeDepartmentHandoff(companyId, dept.id, handoffId);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not mark the handoff done.");
    } finally {
      setBusy("");
    }
  };

  if (departments === null) return <p className="text-[13px] leading-[18px] text-ink-tertiary">Loading departments…</p>;
  if (departments.length === 0) {
    return (
      <section aria-label="Departments">
        <h3 className="text-[13px] font-medium leading-[18px] text-ink">Departments</h3>
        <p className="mt-2 text-[13px] leading-[18px] text-ink-secondary">
          No departments yet. Found the company from a field pack, or add one — a department is a working team, not an empty room.
        </p>
        {error && <p role="alert" className="mt-2 text-[12px] leading-4 text-danger">{error}</p>}
      </section>
    );
  }
  return (
    <section aria-label="Departments">
      <h3 className="text-[13px] font-medium leading-[18px] text-ink">Departments</h3>
      {error && <p role="alert" className="mt-2 text-[12px] leading-4 text-danger">{error}</p>}
      <ul className="mt-2 flex flex-col gap-2">
        {departments.map((dept) => {
          const selectedRole = dept.roles.find((role) => role.role === handoffRole);
          const flow = dept.starterWorkflows[0];
          const openHandoffs = dept.handoffs.filter((entry) => entry.status !== "done");
          const doneHandoffs = dept.handoffs.filter((entry) => entry.status === "done");
          const isFocus = focusDepartmentId === dept.id;
          return (
            <li key={dept.id} aria-current={isFocus ? true : undefined} className={`rounded-xl border px-3 py-2 ${isFocus ? "border-accent/50 bg-accent/5" : "border-hairline bg-card"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium leading-[18px] text-ink">{dept.name}</span>
                  <span className="block text-[12px] leading-4 text-ink-secondary">{dept.goal}</span>
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium leading-4 ${STATUS_STYLE[dept.status]}`}>
                  {STATUS_LABEL[dept.status]}
                </span>
              </div>
              <p className="mt-1 text-[12px] leading-4 text-ink-tertiary">
                Lead: {dept.lead}
                {dept.currentWork ? ` · Working on: ${dept.currentWork}` : ""}
              </p>
              <p className="mt-1 text-[12px] leading-4 text-ink-secondary">
                Open handoffs {openHandoffs.length} · Done {doneHandoffs.length}
              </p>
              {flow && (
                <div className="mt-2 flex gap-2 overflow-x-auto" aria-label={`${flow.name} board`}>
                  {flow.steps.map((step, index) => {
                    const cards: string[] = [];
                    if (index === 0) {
                      if (dept.currentWork) cards.push(dept.currentWork);
                      cards.push(...dept.handoffs.filter((entry) => entry.status === "received").map((entry) => `${entry.fromDepartmentName}: ${entry.task}`));
                    }
                    if (index === flow.steps.length - 1) cards.push(...doneHandoffs.map((entry) => entry.task));
                    return (
                      <div key={step} className="min-w-[140px] flex-1 rounded-lg border border-hairline bg-inset px-2 py-1.5">
                        <p className="text-[12px] font-medium leading-4 text-ink">{step} ({cards.length})</p>
                        {cards.length === 0 ? (
                          <p className="mt-1 text-[12px] leading-4 text-ink-tertiary">—</p>
                        ) : (
                          <ul className="mt-1 flex flex-col gap-1">
                            {cards.map((card) => <li key={card} className="text-[12px] leading-4 text-ink-secondary">{card}</li>)}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-1">
                {(["doing", "done", "blocked"] as const).map((status) => (
                  <button key={status} type="button" disabled={busy === dept.id || dept.status === status}
                    onClick={() => void changeStatus(dept, status)}
                    className="ui-button ui-button-sm touch:min-h-10 disabled:opacity-50">
                    Mark {STATUS_LABEL[status].toLowerCase()}
                  </button>
                ))}
                <button type="button" disabled={departments.length < 2}
                  onClick={() => { setHandoffFor(handoffFor === dept.id ? null : dept.id); setHandoffError(""); setHandoffTo(""); setHandoffTask(""); setHandoffRole(""); setHandoffChecked([]); }}
                  className="ui-button ui-button-sm touch:min-h-10">
                  {handoffFor === dept.id ? "Cancel handoff" : "Hand off work"}
                </button>
              </div>
              {dept.kpis.length > 0 && (
                <p className="mt-2 text-[12px] leading-4 text-ink-secondary">
                  {dept.kpis.map((kpi) => kpi.label).join(" · ")}
                </p>
              )}
              {dept.roles.length > 0 && (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {dept.roles.map((role) => (
                    <li key={role.role} className="rounded-lg border border-hairline bg-inset px-3 py-2">
                      <p className="text-[13px] font-medium leading-[18px] text-ink">{role.role} <span className="font-normal text-ink-tertiary">· {role.botTemplateId}</span></p>
                      <p className="text-[12px] leading-4 text-ink-secondary">{role.focus}</p>
                      <p className="mt-1 text-[12px] leading-4 text-ink-tertiary">Tools: {role.allowedTools.join(", ") || "none"}</p>
                      <p className="text-[12px] leading-4 text-ink-tertiary">Checklist: {role.checklist.join(" · ")}</p>
                      <p className="text-[12px] leading-4 text-ink-tertiary">Done means: {role.doneCriteria.join(" · ")}</p>
                    </li>
                  ))}
                </ul>
              )}
              {dept.starterWorkflows.length > 0 && (
                <p className="mt-2 text-[12px] leading-4 text-ink-secondary">
                  {dept.starterWorkflows.map((flow) => `${flow.name}: ${flow.steps.join(" → ")}`).join(" | ")}
                </p>
              )}
              {dept.handoffs.length > 0 && (
                <ul className="mt-2 flex flex-col gap-1">
                  {dept.handoffs.map((handoff) => (
                    <li key={handoff.id} className="flex flex-wrap items-center gap-2 text-[12px] leading-4 text-ink-secondary">
                      <span className="min-w-0 flex-1">
                        {handoff.fromDepartmentName} → {handoff.toDepartmentName}: {handoff.task} · {handoff.status}
                        {handoff.deliveredFiles.length > 0 ? ` · ${handoff.deliveredFiles.length} file${handoff.deliveredFiles.length === 1 ? "" : "s"} delivered` : ""}
                      </span>
                      {handoff.status === "received" && (
                        <button type="button" disabled={busy === `${dept.id}:${handoff.id}`}
                          onClick={() => void markDone(dept, handoff.id)} className="ui-button ui-button-sm shrink-0 touch:min-h-10 disabled:opacity-50">
                          Mark done
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {handoffFor === dept.id && (
                <div className="mt-2 flex flex-col gap-2 rounded-lg border border-hairline bg-inset px-3 py-2">
                  <label className="text-[12px] leading-4 text-ink-secondary" htmlFor={`handoff-to-${dept.id}`}>Hand off to</label>
                  <select id={`handoff-to-${dept.id}`} value={handoffTo} onChange={(event) => setHandoffTo(event.target.value)}
                    className="w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[13px] leading-[18px] text-ink">
                    <option value="">Pick a department…</option>
                    {departments.filter((entry) => entry.id !== dept.id).map((entry) => (
                      <option key={entry.id} value={entry.id}>{entry.name}</option>
                    ))}
                  </select>
                  <label className="text-[12px] leading-4 text-ink-secondary" htmlFor={`handoff-task-${dept.id}`}>What is the work?</label>
                  <input id={`handoff-task-${dept.id}`} dir="auto" value={handoffTask} onChange={(event) => setHandoffTask(event.target.value)}
                    placeholder="e.g. Check stock for the weekend offer post"
                    className="w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[13px] leading-[18px] text-ink placeholder:text-ink-tertiary" />
                  <label className="text-[12px] leading-4 text-ink-secondary" htmlFor={`handoff-role-${dept.id}`}>Sending role (checklist is checked)</label>
                  <select id={`handoff-role-${dept.id}`} value={handoffRole}
                    onChange={(event) => { setHandoffRole(event.target.value); setHandoffChecked([]); }}
                    className="w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[13px] leading-[18px] text-ink">
                    <option value="">No role — record only</option>
                    {dept.roles.map((role) => <option key={role.role} value={role.role}>{role.role}</option>)}
                  </select>
                  {selectedRole && (
                    <fieldset>
                      <legend className="text-[12px] leading-4 text-ink-secondary">Checklist — all must be done to hand off</legend>
                      {selectedRole.checklist.map((item) => (
                        <label key={item} className="mt-1 flex items-start gap-2 text-[13px] leading-[18px] text-ink">
                          <input type="checkbox" checked={handoffChecked.includes(item)}
                            onChange={(event) => setHandoffChecked((prev) => event.target.checked ? [...prev, item] : prev.filter((entry) => entry !== item))} />
                          <span>{item}</span>
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {handoffError && <p role="alert" className="text-[12px] leading-4 text-danger">{handoffError}</p>}
                  <div>
                    <button type="button" disabled={busy === dept.id} onClick={() => void submitHandoff(dept)}
                      className="ui-button ui-button-sm ui-button-primary touch:min-h-10 disabled:opacity-50">
                      Send handoff
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
