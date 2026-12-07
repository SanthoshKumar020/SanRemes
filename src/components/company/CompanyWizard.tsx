import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { Building2, Check, ChevronRight, ExternalLink, Users, X } from "lucide-react";
import type { CompanyPackId, CompanyProposal, CompanyRecord, FieldPackId } from "../../../shared/company";
import type { FieldPack } from "../../../shared/departments";
import { buildProposal, companyDefaultName, companyPack, defaultWorkspaceDisplay, matchPack, toolRoles } from "@/lib/company";
import { openTeamMeeting } from "@/lib/company-meeting";
import { acceptCompany, activateCompany, connectAppUrl, createCompany, updateCompany } from "@/lib/company-client";
import { preloadConnectedApps } from "@/lib/connected-apps";
import { pollConnector } from "@/lib/connector-poll";
import { t } from "@/lib/i18n";
import { openThread, useStore, api } from "@/state/store";
import { useShowThreads } from "@/lib/thread-preferences";
import { useModalDialog } from "@/hooks/use-modal-dialog";
import { getFieldPack, listDepartments } from "@/lib/departments-client";
import { scheduleStandup } from "@/lib/company-ui-client";

import { ConnectButton } from "../ConnectButton";
import { FieldPicker } from "./FieldPicker";

type Step = "field" | "name" | "first" | "setup" | "done";

/** The field decides the company pack: the departments, the words, and the
 * numbers all follow from it. */
const FIELD_TO_PACK: Record<FieldPackId, CompanyPackId> = {
  "marketing-agency": "marketing",
  saas: "software",
  shop: "small-business",
  clinic: "small-business",
  restaurant: "small-business",
  school: "student",
  services: "small-business",
};

const DEFAULT_GOAL_DAYS = 30;

/** Found a company in four screens, field first: the field, the name and
 * mission, the first department and first goal, then the first integrations
 * and the setup checklist. On completion the company exists with its
 * departments seeded, its cockpit populated, and its first standup
 * scheduled for tomorrow morning. Nothing starts before the person accepts
 * the proposal, and nobody is invited — the team is the departments. */
export function CompanyWizard({ onClose, onStarted, onOpenWorkspace, onOpenCompanyHome }: {
  onClose: () => void;
  onStarted?: (company: CompanyRecord) => void;
  onOpenWorkspace?: (company: CompanyRecord) => void;
  onOpenCompanyHome?: (company: CompanyRecord, firstDepartmentId?: string) => void;
}) {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const dialog = useRef<HTMLDivElement>(null);
  useModalDialog(dialog, onClose);
  const [step, setStep] = useState<Step>("field");
  const [fieldPackId, setFieldPackId] = useState<FieldPackId | null>(null);
  const [goal, setGoal] = useState("");
  const [name, setName] = useState("");
  const [packId, setPackId] = useState<CompanyPackId | null>(null);
  const [proposal, setProposal] = useState<CompanyProposal | null>(null);
  const [company, setCompany] = useState<CompanyRecord | null>(null);
  const [connected, setConnected] = useState<Record<string, boolean>>({});
  const [connecting, setConnecting] = useState<string | null>(null);
  const pollStop = useRef<(() => void) | null>(null);
  useEffect(() => () => { pollStop.current?.(); }, []);
  const [starting, setStarting] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [folder, setFolder] = useState("");
  const [folderSaved, setFolderSaved] = useState(false);
  const [doneGroupId, setDoneGroupId] = useState<string | null>(null);
  const [doneThreadId, setDoneThreadId] = useState<string | null>(null);
  const [fieldPack, setFieldPack] = useState<FieldPack | null>(null);
  const [firstDepartment, setFirstDepartment] = useState("");
  const [firstDepartmentId, setFirstDepartmentId] = useState<string | undefined>(undefined);
  const [firstGoal, setFirstGoal] = useState("");
  const [firstGoalDue, setFirstGoalDue] = useState("");
  const [standupAt, setStandupAt] = useState<number | null>(null);

  useEffect(() => {
    if (step !== "setup" || !proposal) return;
    let cancelled = false;
    void preloadConnectedApps(true).then((inventory) => {
      if (cancelled) return;
      const next: Record<string, boolean> = {};
      for (const entry of proposal.tools) next[entry.slug] = inventory.services[entry.slug]?.connected === true;
      setConnected(next);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [step, proposal]);

  useEffect(() => {
    if (step !== "first" || !fieldPackId) return;
    let cancelled = false;
    void getFieldPack(fieldPackId).then((pack) => {
      if (cancelled) return;
      setFieldPack(pack);
      setFirstDepartment((current) => current || pack.departments[0]?.name || "");
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [step, fieldPackId]);

  const pack = packId ? companyPack(packId) : null;

  const toFirst = () => {
    const trimmed = goal.trim();
    if (!trimmed) {
      setError(t("company.goalRequired"));
      return;
    }
    const chosen = fieldPackId ? FIELD_TO_PACK[fieldPackId] : (matchPack(trimmed) ?? "software");
    setPackId(chosen);
    const built = buildProposal(trimmed, chosen);
    setProposal(built);
    setFirstGoal(built.firstMilestone);
    const due = new Date();
    due.setDate(due.getDate() + DEFAULT_GOAL_DAYS);
    setFirstGoalDue(due.toISOString().slice(0, 10));
    setError("");
    setStep("first");
  };

  const accept = async () => {
    if (!proposal || !packId) return;
    if (!firstGoal.trim()) {
      setError("Say what the first goal is — it is what the first department works toward.");
      return;
    }
    setStarting(true);
    setError("");
    try {
      const dueAt = firstGoalDue ? new Date(`${firstGoalDue}T00:00:00`).getTime() : undefined;
      const created = await createCompany({
        goal: goal.trim(),
        name: name.trim() || companyDefaultName(goal.trim(), packId),
        packId,
        ...(fieldPackId ? { fieldPackId } : {}),
        proposal: {
          ...proposal,
          mission: goal.trim(),
          firstMilestone: firstGoal.trim(),
          ...(dueAt !== undefined ? { firstGoalDueAt: dueAt } : {}),
        },
      });
      const accepted = await acceptCompany(created.id);
      setCompany(accepted);
      setFolder(defaultWorkspaceDisplay(accepted.id, accepted.name));
      try {
        const standup = await scheduleStandup(accepted.id);
        setStandupAt(standup.scheduledFor);
      } catch {
        setStandupAt(null);
      }
      try {
        const departments = await listDepartments(accepted.id);
        const first = departments.find((entry) => entry.name === firstDepartment) ?? departments[0];
        setFirstDepartmentId(first?.id);
        if (first) setFirstDepartment(first.name);
      } catch {
        setFirstDepartmentId(undefined);
      }
      setStep("setup");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setStarting(false);
    }
  };

  const saveFolder = async () => {
    if (!company) return;
    setStarting(true);
    setError("");
    try {
      const chosen = folder.trim();
      if (!chosen) {
        setError(t("company.folderRequired"));
        return;
      }
      setCompany(await updateCompany(company.id, { workspaceRoot: chosen }));
      setFolderSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setStarting(false);
    }
  };

  const pickFolder = async () => {
    const chosen = await window.ogb?.pickFolder?.();
    if (chosen) setFolder(chosen);
  };

  const connect = async (slug: string) => {
    setConnecting(slug);
    setError("");
    try {
      const before = (await preloadConnectedApps(true)).services[slug];
      const url = await connectAppUrl(slug);
      window.open(url, "_blank", "noopener");
      pollStop.current?.();
      pollStop.current = pollConnector(before, () => preloadConnectedApps(true).then((inventory) => inventory.services[slug]), (result) => {
        pollStop.current = null;
        setConnecting(null);
        if (result === "connected") void refreshConnections();
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setConnecting(null);
    }
  };

  const refreshConnections = async () => {
    if (!proposal) return;
    try {
      const inventory = await preloadConnectedApps(true);
      const next: Record<string, boolean> = {};
      for (const entry of proposal.tools) next[entry.slug] = inventory.services[entry.slug]?.connected === true;
      setConnected(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  /** Create the role bots and the room, then activate the company with the
   * connections already made as grants for the roles that use each tool. */
  const startTeam = async () => {
    if (!company || !proposal || !pack) return;
    setStarting(true);
    setError("");
    try {
      const bots: Array<{ role: string; botId: string }> = [];
      for (const role of proposal.roles) {
        setProgress(t("company.startingRole", { role: role.role }));
        const created = await api<{ bot?: { id: string } }>("/api/bots", {
          method: "POST",
          body: JSON.stringify({ name: role.role, title: role.focus, description: t("company.botDescription", { company: company.name, role: role.role }) }),
        });
        if (!created.bot?.id) throw new Error(t("company.botCreateFailed", { role: role.role }));
        bots.push({ role: role.role, botId: created.bot.id });
      }
      setProgress(t("company.startingRoom"));
      const room = await api<{ group?: { id: string; threadId: string } }>("/api/groups", {
        method: "POST",
        body: JSON.stringify({ name: company.name, memberIds: bots.map((entry) => entry.botId) }),
      });
      if (!room.group?.id) throw new Error(t("company.roomCreateFailed"));
      if (company.workspaceRoot) {
        try {
          await api(`/api/groups/${room.group.id}`, { method: "PATCH", body: JSON.stringify({ cwd: company.workspaceRoot }) });
        } catch {
          // The room still works; its folder can be set from the room itself.
        }
      }
      const grants = proposal.tools
        .filter((entry) => connected[entry.slug])
        .map((entry) => ({ app: entry.slug, appLabel: entry.label, allowedRoles: toolRoles(pack, entry.slug) }));
      const active = await activateCompany(company.id, { groupId: room.group.id, bots, connections: grants });
      setCompany(active);
      setDoneGroupId(room.group.id);
      setDoneThreadId(room.group.threadId);
      setStep("done");
      onStarted?.(active);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setStarting(false);
      setProgress("");
    }
  };

  const openRoom = () => {
    if (!doneGroupId || !doneThreadId) return;
    const firstBot = company?.bots[0]?.botId ?? "";
    openThread(dispatch, { botId: firstBot, threadId: doneThreadId }, state, showThreads);
    onClose();
  };

  const meetTeam = (event: ReactMouseEvent<HTMLElement>) => {
    if (!doneGroupId) return;
    openTeamMeeting(doneGroupId, event.currentTarget);
    onClose();
  };

  const openHome = () => {
    if (!company) return;
    onOpenCompanyHome?.(company, firstDepartmentId);
    onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !starting) onClose();
    }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="company-wizard-title" tabIndex={-1}
        className="max-h-[90vh] w-full max-w-[520px] overflow-y-auto rounded-2xl border border-hairline/50 bg-panel p-5 text-ink shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="company-wizard-title" className="flex items-center gap-2 text-[20px] font-semibold leading-7 tracking-[-0.01em]">
            <Building2 size={18} aria-hidden="true" />
            {t("company.startTitle")}
          </h2>
          <button type="button" aria-label={t("botSettings.simple.close")} onClick={onClose} disabled={starting}
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-ink/[0.06] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50">
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-danger/40 bg-danger/5 px-3 py-2 text-[13px] leading-[18px] text-danger">{error}</p>
        )}

        {step === "field" && (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-[12px] leading-4 text-ink-tertiary">Step 1 of 4</p>
            <div>
              <p className="text-[13px] font-medium leading-[18px] text-ink">What kind of company is this?</p>
              <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">
                The field comes first: it decides the departments, the starter work, and the words the company uses.
              </p>
            </div>
            <FieldPicker value={fieldPackId} onChange={setFieldPackId} />
            <div className="flex justify-between gap-2">
              <button type="button" className="ui-button touch:min-h-10" onClick={() => setStep("name")}>
                Skip — decide later
              </button>
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={() => setStep("name")} disabled={!fieldPackId}>
                Continue
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {step === "name" && (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-[12px] leading-4 text-ink-tertiary">Step 2 of 4</p>
            <div>
              <label htmlFor="company-name" className="text-[13px] font-medium leading-[18px] text-ink">{t("company.nameLabel")}</label>
              <input id="company-name" dir="auto" value={name} onChange={(event) => setName(event.target.value)}
                placeholder={t("company.namePlaceholder")}
                className="mt-1 w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[15px] leading-[22px] text-ink placeholder:text-ink-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
            </div>
            <div>
              <label htmlFor="company-goal" className="text-[13px] font-medium leading-[18px] text-ink">{t("company.goalLabel")}</label>
              <textarea id="company-goal" dir="auto" value={goal} rows={3} onChange={(event) => setGoal(event.target.value)}
                placeholder={t("company.goalPlaceholder")}
                className="mt-1 w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[15px] leading-[22px] text-ink placeholder:text-ink-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
              <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">
                One sentence, in your own words. It becomes the mission on the company home.
              </p>
            </div>
            <div className="flex justify-between gap-2">
              <button type="button" className="ui-button touch:min-h-10" onClick={() => setStep("field")}>{t("company.back")}</button>
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={toFirst} disabled={!goal.trim()}>
                Continue
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {step === "first" && proposal && pack && (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-[12px] leading-4 text-ink-tertiary">Step 3 of 4</p>
            <div>
              <label htmlFor="company-first-goal" className="text-[13px] font-medium leading-[18px] text-ink">First goal</label>
              <input id="company-first-goal" dir="auto" value={firstGoal} onChange={(event) => setFirstGoal(event.target.value)}
                className="mt-1 w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[15px] leading-[22px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
              <label htmlFor="company-first-goal-due" className="mt-2 block text-[13px] font-medium leading-[18px] text-ink">Target date</label>
              <input id="company-first-goal-due" type="date" value={firstGoalDue} onChange={(event) => setFirstGoalDue(event.target.value)}
                className="mt-1 w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[15px] leading-[22px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
              <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">
                The goal is what the first department works toward — it shows on the home screen with its target date.
              </p>
            </div>
            {fieldPack && (
              <fieldset>
                <legend className="text-[13px] font-medium leading-[18px] text-ink">First department</legend>
                <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">
                  You start with this one. The rest of the {fieldPack.label} departments are seeded too, and you open them when you need them.
                </p>
                <div className="mt-2 flex flex-col gap-2">
                  {fieldPack.departments.map((candidate) => {
                    const selected = firstDepartment === candidate.name;
                    return (
                      <button key={candidate.name} type="button" aria-pressed={selected} onClick={() => setFirstDepartment(candidate.name)}
                        className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${selected ? "border-accent/50 bg-accent/5" : "border-hairline bg-card hover:bg-ink/[0.03]"}`}>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-medium leading-[18px] text-ink">{candidate.name}</span>
                          <span className="block text-[12px] leading-4 text-ink-secondary">{candidate.goal}</span>
                          <span className="mt-0.5 block text-[12px] leading-4 text-ink-tertiary">Lead: {candidate.lead}</span>
                        </span>
                        {selected && <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-accent" />}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
            <div>
              <p className="text-[13px] font-medium leading-[18px] text-ink">{t("company.teamLabel")}</p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {proposal.roles.map((role) => (
                  <li key={role.role} className="flex items-start gap-2 rounded-lg border border-hairline bg-card px-3 py-2">
                    <Users size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-secondary" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium leading-[18px] text-ink">{role.role}</span>
                      <span className="block text-[12px] leading-4 text-ink-secondary">{role.focus}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[12px] leading-4 text-ink-tertiary">
                {t("company.proposalIntro", { pack: pack.label })}
              </p>
            </div>
            <div className="flex justify-between gap-2">
              <button type="button" className="ui-button touch:min-h-10" onClick={() => setStep("name")} disabled={starting}>{t("company.back")}</button>
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={() => void accept()} disabled={starting || !firstGoal.trim()}>
                {starting ? t("company.accepting") : t("company.acceptProposal")}
              </button>
            </div>
          </div>
        )}

        {step === "setup" && proposal && company && (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-[12px] leading-4 text-ink-tertiary">Step 4 of 4 — setup checklist</p>
            <p className="text-[13px] leading-[18px] text-ink-secondary">
              {company.name} exists now: {firstDepartment ? `starting in ${firstDepartment}, ` : ""}first goal “{firstGoal}”.
              {standupAt ? ` First standup scheduled for ${new Date(standupAt).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}.` : " The first standup could not be scheduled — set it from Standup later."}
            </p>
            <div>
              <p className="text-[13px] font-medium leading-[18px] text-ink">Workspace folder</p>
              <p dir="auto" className="mt-1 truncate rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[13px] text-ink" title={folder}>{folder}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={!window.ogb?.pickFolder} onClick={() => void pickFolder()}>
                  {t("company.folderChoose")}
                </button>
                <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => void saveFolder()} disabled={starting || !folder.trim() || folderSaved}>
                  {folderSaved ? "Folder saved ✓" : t("company.folderContinue")}
                </button>
              </div>
              <p className="mt-1 text-[12px] leading-4 text-ink-tertiary">Optional — the company works without a folder; its workspace features need one.</p>
            </div>
            <div>
              <p className="text-[13px] font-medium leading-[18px] text-ink">First integrations</p>
              <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">{t("company.connectIntro")}</p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {proposal.tools.map((entry) => {
                  const isConnected = connected[entry.slug] === true;
                  return (
                    <li key={entry.slug} className="flex items-center gap-2 rounded-lg border border-hairline bg-card px-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-medium leading-[18px] text-ink">{entry.label}</span>
                        <span className="block text-[12px] leading-4 text-ink-secondary">{t(entry.required ? "company.toolRequired" : "company.toolOptional")}</span>
                      </span>
                      {isConnected ? (
                        <span className="flex shrink-0 items-center gap-1 text-[12px] font-medium leading-4 text-success">
                          <Check size={14} aria-hidden="true" />{t("company.connected")}
                        </span>
                      ) : (
                        <ConnectButton label={t("company.connectTool", { app: entry.label })} connectingLabel={t("company.connecting")}
                          connecting={connecting === entry.slug} onConnect={() => void connect(entry.slug)}
                          onCancel={() => { pollStop.current?.(); pollStop.current = null; setConnecting(null); }}
                          icon={<ExternalLink size={14} aria-hidden="true" />}
                          className="ui-button ui-button-sm shrink-0 touch:min-h-10" />
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-[12px] leading-4 text-ink-tertiary">{t("company.connectNote")}</p>
            </div>
            <p className="text-[12px] leading-4 text-ink-tertiary">
              Nobody to invite yet — your team is the departments above. Invite a partner or accountant later, from Settings → People, once the first work is done.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => void refreshConnections()}>{t("company.refreshConnections")}</button>
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={() => void startTeam()} disabled={starting}>
                {starting ? (progress || t("company.starting")) : t("company.startTeam")}
              </button>
            </div>
          </div>
        )}

        {step === "done" && company && (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-[13px] leading-[18px] text-ink-secondary">{t("company.doneBody", { name: company.name })}</p>
            <ul className="flex flex-col gap-1.5">
              {company.bots.map((entry) => (
                <li key={entry.botId} className="flex items-center gap-2 rounded-lg border border-hairline bg-card px-3 py-2">
                  <Users size={15} aria-hidden="true" className="shrink-0 text-ink-secondary" />
                  <span className="text-[13px] leading-[18px] text-ink">{entry.role}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={openHome}>Open company home</button>
              {company.workspaceRoot && onOpenWorkspace && (
                <button type="button" className="ui-button touch:min-h-10" onClick={() => onOpenWorkspace(company)}>{t("company.openWorkspace")}</button>
              )}
              <button type="button" className="ui-button touch:min-h-10" onClick={openRoom}>{t("company.openRoom")}</button>
              <button type="button" className="ui-button touch:min-h-10" onClick={meetTeam}>{t("company.meetTeam")}</button>
              <button type="button" className="ui-button touch:min-h-10" onClick={onClose}>{t("company.close")}</button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
