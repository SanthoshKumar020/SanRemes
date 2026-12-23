import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { Building2, Check, ChevronRight, ExternalLink, Users, X } from "lucide-react";
import type { CompanyPackId, CompanyProposal, CompanyRecord, CompanyTool } from "../../../shared/company";
import { COMPANY_PACKS, buildProposal, companyDefaultName, companyPack, companyToolStanding, companyToolStandingKey, defaultWorkspaceDisplay, matchPack, splitCompanyTools, toolRoles, workspaceFolderNeeded } from "@/lib/company";
import { openTeamMeeting } from "@/lib/company-meeting";
import { acceptCompany, activateCompany, connectAppUrl, createCompany, updateCompany } from "@/lib/company-client";
import { preloadConnectedApps } from "@/lib/connected-apps";
import { reserveConnectionPage } from "@/lib/connector-oauth";
import { applyCompanyConnectionRead, connectFreeMcpTool, freeMcpTool, readCompanyConnections, type FreeMcpServer } from "@/lib/free-mcp";
import { CONNECT_POLL_MS, connectPollVerdict, connectorStanding, connectorStandingLabel, justConnectedMessage, mergeInventoryRead, type InventoryReadState } from "@/lib/connector-status";
import { t } from "@/lib/i18n";
import { openThread, useStore, api } from "@/state/store";
import { useShowThreads } from "@/lib/thread-preferences";
import { useModalDialog } from "@/hooks/use-modal-dialog";

type Step = "goal" | "proposal" | "folder" | "connect" | "done";

/** Start a company: the goal, the Coordinator's proposal, the tools, then the
 * room. Nothing starts before the person accepts the proposal. */
export function CompanyWizard({ onClose, onStarted, onViewOverview, resumeCompany }: {
  onClose: () => void;
  onStarted?: (company: CompanyRecord) => void;
  onViewOverview?: (company: CompanyRecord) => void;
  /** A company whose setup was left unfinished; resumes where it stopped. */
  resumeCompany?: CompanyRecord;
}) {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const dialog = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>(() => !resumeCompany ? "goal" : resumeCompany.status === "proposed" ? "proposal" : workspaceFolderNeeded(resumeCompany.packId) && !resumeCompany.workspaceRoot ? "folder" : "connect");
  const [goal, setGoal] = useState(resumeCompany?.goal ?? "");
  const [name, setName] = useState(resumeCompany?.name ?? "");
  const [packId, setPackId] = useState<CompanyPackId | null>(resumeCompany?.packId ?? null);
  const [proposal, setProposal] = useState<CompanyProposal | null>(resumeCompany?.proposal ?? null);
  const [company, setCompany] = useState<CompanyRecord | null>(resumeCompany ?? null);
  const [connected, setConnected] = useState<Record<string, boolean>>({});
  const [connecting, setConnecting] = useState<ReadonlySet<string>>(new Set());
  const [awaiting, setAwaiting] = useState<ReadonlySet<string>>(new Set());
  const [awaitingAdvanced, setAwaitingAdvanced] = useState<ReadonlySet<string>>(new Set());
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [failedTools, setFailedTools] = useState<Record<string, string>>({});
  const [anotherWay, setAnotherWay] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [folder, setFolder] = useState(() => resumeCompany ? resumeCompany.workspaceRoot ?? defaultWorkspaceDisplay(resumeCompany.id, resumeCompany.name) : "");
  const [doneGroupId, setDoneGroupId] = useState<string | null>(null);
  const [doneThreadId, setDoneThreadId] = useState<string | null>(null);
  const [justConnected, setJustConnected] = useState("");
  const closeWizard = useCallback(() => {
    if (step === "done" && company && onViewOverview) onViewOverview(company);
    else onClose();
  }, [step, company, onViewOverview, onClose]);
  useModalDialog(dialog, closeWizard);

  const pack = packId ? companyPack(packId) : null;
  const steps: Step[] = packId && workspaceFolderNeeded(packId)
    ? ["goal", "proposal", "folder", "connect", "done"]
    : ["goal", "proposal", "connect", "done"];
  const toProposal = () => {
    const trimmed = goal.trim();
    if (!trimmed) {
      setError(t("company.goalRequired"));
      return;
    }
    const chosen = packId ?? matchPack(trimmed) ?? "software";
    setPackId(chosen);
    setProposal(buildProposal(trimmed, chosen));
    setError("");
    setStep("proposal");
  };

  const accept = async () => {
    if (!proposal || !packId) return;
    setStarting(true);
    setError("");
    try {
      const created = company ?? await createCompany({ goal: goal.trim(), name: name.trim() || companyDefaultName(goal.trim(), packId), packId, proposal });
      const accepted = created.status === "proposed" ? await acceptCompany(created.id) : created;
      setCompany(accepted);
      setFolder(defaultWorkspaceDisplay(accepted.id, accepted.name));
      setStep(workspaceFolderNeeded(packId) ? "folder" : "connect");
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
      setStep("connect");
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

  /** The primary route: the provider's own free MCP server where one exists,
   *  otherwise the Apps sign-in. The Apps route stays available as the
   *  advanced secondary under "Connect another way" for free tools. */
  const connect = async (slug: string, advanced = false) => {
    setConnecting((current) => new Set(current).add(slug));
    setError("");
    setSkipped((current) => {
      if (!current.has(slug)) return current;
      const next = new Set(current);
      next.delete(slug);
      return next;
    });
    setFailedTools((current) => {
      if (!(slug in current)) return current;
      const next = { ...current };
      delete next[slug];
      return next;
    });
    const launch = !advanced && freeMcpTool(slug) ? reserveConnectionPage() : null;
    try {
      if (launch) {
        await connectFreeMcpTool(slug, { api, open: (url) => launch.open(url) });
        const next = await refreshConnections();
        if (next?.[slug] !== true) setAwaiting((current) => new Set(current).add(slug));
      } else {
        const url = await connectAppUrl(slug);
        window.open(url, "_blank", "noopener");
        setAwaiting((current) => new Set(current).add(slug));
        if (advanced) setAwaitingAdvanced((current) => new Set(current).add(slug));
      }
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      const label = proposal?.tools.find((entry) => entry.slug === slug)?.label ?? slug;
      setFailedTools((current) => ({ ...current, [slug]: t("company.toolConnectFailed", { app: label, reason }) }));
    } finally {
      launch?.cancel();
      setConnecting((current) => {
        const next = new Set(current);
        next.delete(slug);
        return next;
      });
    }
  };

  const inventoryRef = useRef<InventoryReadState>({ seq: 0, connected: {} });
  const readSeqRef = useRef(0);
  const refreshConnections = useCallback(async (): Promise<Record<string, boolean> | null> => {
    if (!proposal) return null;
    const seq = ++readSeqRef.current;
    try {
      const read = await readCompanyConnections(
        proposal.tools,
        () => preloadConnectedApps(true),
        async () => ((await api<{ servers?: FreeMcpServer[] }>("/api/mcp/servers")).servers ?? []),
      );
      if (!read) return null;
      const next = applyCompanyConnectionRead(inventoryRef.current.connected, read);
      const merged = mergeInventoryRead(inventoryRef.current, seq, next);
      inventoryRef.current = merged.state;
      if (!merged.applied) return merged.state.connected;
      if (merged.flipped.length > 0) {
        setJustConnected(justConnectedMessage(merged.flipped.map(
          (slug) => proposal.tools.find((entry) => entry.slug === slug)?.label ?? slug,
        )));
        setFailedTools((current) => {
          if (!merged.flipped.some((slug) => slug in current)) return current;
          const copy = { ...current };
          for (const slug of merged.flipped) delete copy[slug];
          return copy;
        });
      }
      setConnected(merged.state.connected);
      return merged.state.connected;
    } catch {
      return null;
    }
  }, [proposal]);

  useEffect(() => {
    if (step !== "connect" || !proposal) return;
    let cancelled = false;
    void refreshConnections().then((next) => {
      if (!cancelled && next === null) setError(t("connectors.empty.errorDesc"));
    });
    return () => { cancelled = true; };
  }, [step, proposal, refreshConnections]);

  useEffect(() => {
    if (!justConnected) return;
    const timer = setTimeout(() => setJustConnected(""), 6_000);
    return () => clearTimeout(timer);
  }, [justConnected]);

  const pollRef = useRef(new Map<string, { tries: number; failures: number }>());
  const awaitingRef = useRef(awaiting);
  awaitingRef.current = awaiting;
  const hasAwaiting = awaiting.size > 0;
  // After sign-in pages open, keep re-checking the inventory so each row flips
  // to Connected on its own; returning to this tab checks at once. Every tool
  // still signing in is watched in the same read, each with its own timeout,
  // so starting a second tool never stops the first one's watch. A timeout or
  // repeated failed reads end in needs-attention with retry/skip, not a wait.
  useEffect(() => {
    if (!hasAwaiting || step !== "connect") return;
    let checking = false;
    const check = () => {
      if (checking) return;
      checking = true;
      const watched = [...awaitingRef.current];
      void refreshConnections().then((next) => {
        const settled: string[] = [];
        for (const slug of watched) {
          const poll = pollRef.current.get(slug) ?? { tries: 0, failures: 0 };
          poll.tries += 1;
          poll.failures = next === null ? poll.failures + 1 : 0;
          pollRef.current.set(slug, poll);
          const verdict = connectPollVerdict({ connected: next?.[slug] === true, tries: poll.tries, failures: poll.failures });
          if (verdict === "waiting") continue;
          settled.push(slug);
          pollRef.current.delete(slug);
          if (verdict !== "connected") {
            const label = proposal?.tools.find((entry) => entry.slug === slug)?.label ?? slug;
            setFailedTools((current) => ({
              ...current,
              [slug]: t(verdict === "unreachable" ? "company.connectUnreachable" : "company.connectTimedOut", { app: label }),
            }));
          }
        }
        if (settled.length > 0) {
          const drop = (current: ReadonlySet<string>) => {
            const remaining = new Set(current);
            for (const slug of settled) remaining.delete(slug);
            return remaining;
          };
          setAwaiting(drop);
          setAwaitingAdvanced(drop);
        }
      }).finally(() => { checking = false; });
    };
    const timer = setInterval(check, CONNECT_POLL_MS);
    const onReturn = () => {
      if (document.visibilityState === "visible") check();
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [hasAwaiting, proposal, refreshConnections, step]);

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
      const fresh = await refreshConnections();
      const grants = proposal.tools
        .filter((entry) => fresh?.[entry.slug] ?? connected[entry.slug])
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

  const connectRow = (entry: CompanyTool) => {
              
                const isConnected = connected[entry.slug] === true;
                const isSkipped = !isConnected && skipped.has(entry.slug);
                const failure = failedTools[entry.slug];
                const standing = failure && !isConnected
                  ? { state: "needs-attention" as const, reason: failure }
                  : connectorStanding({
                    busy: connecting.has(entry.slug) || awaiting.has(entry.slug),
                    status: { connected: isConnected },
                  });
                const roles = pack ? toolRoles(pack, entry.slug) : [];
                const toolStanding = companyToolStanding(entry.slug);
                return (
                  <li key={entry.slug} className="flex flex-col gap-1.5 rounded-lg border border-hairline bg-card px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-medium leading-[18px] text-ink">{entry.label}</span>
                        <span className="block text-[12px] leading-4 text-ink-secondary">
                          {t(entry.required ? "company.toolRequired" : "company.toolOptional")}
                          {roles.length > 0 && <> · {t("company.grantRoles", { roles: roles.join(", ") })}</>}
                        </span>
                        {toolStanding && !isConnected && (
                          <span data-tool-standing={toolStanding} className="block text-[12px] font-medium leading-4 text-warning">
                            {t(companyToolStandingKey(toolStanding))}
                          </span>
                        )}
                      </span>
                      <span data-connector-state={standing.state} title={standing.reason}
                        className={`flex shrink-0 items-center gap-1 text-[12px] font-medium leading-4 ${standing.state === "connected" ? "text-success" : standing.state === "needs-attention" ? "text-warning" : "text-ink-secondary"}`}>
                        {isConnected && <Check size={14} aria-hidden="true" />}
                        {isSkipped ? t("company.toolSkipped") : connectorStandingLabel(standing.state)}
                      </span>
                      {!isConnected && (
                        <button type="button" data-connect-path={freeMcpTool(entry.slug) ? "free-mcp" : "apps"}
                          className="ui-button ui-button-primary ui-button-sm shrink-0 touch:min-h-10" disabled={connecting.has(entry.slug)}
                          onClick={() => void connect(entry.slug, awaitingAdvanced.has(entry.slug))}>
                          {connecting.has(entry.slug)
                            ? t("company.connecting")
                            : awaiting.has(entry.slug)
                              ? t("connectors.card.openAgain")
                              : failure
                                ? t("connectors.action.retry")
                                : freeMcpTool(entry.slug)
                                  ? t("company.connectFree", { app: entry.label })
                                  : t("company.connectTool", { app: entry.label })}
                          <ExternalLink size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {failure && !isConnected && (
                      <p role="alert" className="text-[12px] leading-4 text-danger">{failure}</p>
                    )}
                    {!isConnected && (
                      <div className="flex flex-wrap items-center gap-2">
                        {!isSkipped && (
                          <button type="button" className="ui-button ui-button-sm touch:min-h-10"
                            onClick={() => setSkipped((current) => new Set(current).add(entry.slug))}>
                            {t("company.toolSkip")}
                          </button>
                        )}
                        <button type="button" className="ui-button ui-button-sm touch:min-h-10" aria-expanded={anotherWay === entry.slug}
                          onClick={() => setAnotherWay((current) => current === entry.slug ? null : entry.slug)}>
                          {t("company.connectAnotherWay")}
                        </button>
                      </div>
                    )}
                    {anotherWay === entry.slug && !isConnected && (
                      <div className="flex flex-col items-start gap-1.5">
                        <p className="text-[12px] leading-4 text-ink-secondary">
                          {t(freeMcpTool(entry.slug) ? "company.connectAdvancedHint" : "company.connectAnotherWayHint", { app: entry.label })}
                        </p>
                        {freeMcpTool(entry.slug) && (
                          <button type="button" data-connect-path="advanced" className="ui-button ui-button-sm touch:min-h-10"
                            disabled={connecting.has(entry.slug)}
                            onClick={() => void connect(entry.slug, true)}>
                            {t("company.connectAdvanced", { app: entry.label })}
                            <ExternalLink size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
  };
  const requiredConnected = proposal !== null
    && splitCompanyTools(proposal.tools).required.every((entry) => connected[entry.slug] === true);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !starting) closeWizard();
    }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="company-wizard-title" tabIndex={-1}
        className="max-h-[90vh] w-full max-w-[520px] overflow-y-auto rounded-2xl border border-hairline/50 bg-panel p-5 text-ink shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="company-wizard-title" className="flex items-center gap-2 text-[20px] font-semibold leading-7 tracking-[-0.01em]">
            <Building2 size={18} aria-hidden="true" />
            {t("company.startTitle")}
          </h2>
          <button type="button" aria-label={t("botSettings.simple.close")} onClick={closeWizard} disabled={starting}
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-ink/[0.06] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50">
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <p className="mt-1 text-[12px] leading-4 text-ink-tertiary">
          {t("company.stepOf", { step: steps.indexOf(step) + 1, total: steps.length })}
        </p>

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-danger/40 bg-danger/5 px-3 py-2 text-[13px] leading-[18px] text-danger">{error}</p>
        )}

        {justConnected && (
          <p role="status" className="mt-3 flex items-center gap-1.5 rounded-lg border border-success/40 bg-success/5 px-3 py-2 text-[13px] font-medium leading-[18px] text-success">
            <Check size={14} aria-hidden="true" />{justConnected}
          </p>
        )}

        {step === "goal" && (
          <div className="mt-4 flex flex-col gap-4">
            <div>
              <label htmlFor="company-goal" className="text-[13px] font-medium leading-[18px] text-ink">{t("company.goalLabel")}</label>
              <textarea id="company-goal" dir="auto" value={goal} rows={3} onChange={(event) => setGoal(event.target.value)}
                placeholder={t("company.goalPlaceholder")}
                className="mt-1 w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[15px] leading-[22px] text-ink placeholder:text-ink-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
            </div>
            <div>
              <label htmlFor="company-name" className="text-[13px] font-medium leading-[18px] text-ink">{t("company.nameLabel")}</label>
              <input id="company-name" dir="auto" value={name} onChange={(event) => setName(event.target.value)}
                placeholder={t("company.namePlaceholder")}
                className="mt-1 w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[15px] leading-[22px] text-ink placeholder:text-ink-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
            </div>
            <fieldset>
              <legend className="text-[13px] font-medium leading-[18px] text-ink">{t("company.packLabel")}</legend>
              <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">{t("company.packHint")}</p>
              <div className="mt-2 flex flex-col gap-2">
                {COMPANY_PACKS.map((candidate) => {
                  const matched = !packId && matchPack(goal) === candidate.id;
                  const selected = (packId ?? matchPack(goal) ?? null) === candidate.id;
                  return (
                    <button key={candidate.id} type="button" aria-pressed={selected} onClick={() => setPackId(candidate.id)}
                      className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus ${selected ? "border-accent/50 bg-accent/5" : "border-hairline bg-card hover:bg-ink/[0.03]"}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-medium leading-[18px] text-ink">
                          {candidate.label}{matched ? ` · ${t("company.packMatched")}` : ""}
                        </span>
                        <span className="block text-[12px] leading-4 text-ink-secondary">{candidate.blurb}</span>
                        <span className="mt-0.5 block text-[12px] leading-4 text-ink-tertiary">
                          {candidate.roles.map((role) => role.role).join(" · ")}
                        </span>
                      </span>
                      {selected && <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-accent" />}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            {!goal.trim() && <p className="text-[12px] leading-4 text-ink-tertiary">{t("company.goalRequired")}</p>}
            <div className="flex justify-end">
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={toProposal} disabled={!goal.trim()}>
                {t("company.seeProposal")}
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {step === "proposal" && proposal && pack && (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-[13px] leading-[18px] text-ink-secondary">{t("company.proposalIntro", { pack: pack.label })}</p>
            <div>
              <label htmlFor="company-mission" className="text-[13px] font-medium leading-[18px] text-ink">{t("company.missionLabel")}</label>
              <textarea id="company-mission" dir="auto" value={proposal.mission} rows={2}
                onChange={(event) => setProposal({ ...proposal, mission: event.target.value })}
                className="mt-1 w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[15px] leading-[22px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
            </div>
            <div>
              <p className="text-[13px] font-medium leading-[18px] text-ink">{t("company.teamLabel")}</p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {proposal.roles.map((role, index) => (
                  <li key={role.role} className="flex items-start gap-2 rounded-lg border border-hairline bg-card px-3 py-2">
                    <Users size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-secondary" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium leading-[18px] text-ink">{role.role}</span>
                      <span className="block text-[12px] leading-4 text-ink-secondary">{role.focus}</span>
                    </span>
                    <button type="button" aria-label={t("company.removeRole", { role: role.role })} disabled={proposal.roles.length <= 1}
                      onClick={() => setProposal({ ...proposal, roles: proposal.roles.filter((_, i) => i !== index) })}
                      className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-secondary hover:bg-ink/[0.06] hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50">
                      <X size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[13px] font-medium leading-[18px] text-ink">{t("company.toolsLabel")}</p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {splitCompanyTools(proposal.tools).required.map((entry) => {
                  const toolStanding = companyToolStanding(entry.slug);
                  return (
                    <li key={entry.slug} className="flex items-center gap-2 rounded-lg border border-hairline bg-card px-3 py-2">
                      <span className="min-w-0 flex-1 text-[13px] leading-[18px] text-ink">
                        {entry.label}
                        {toolStanding && (
                          <span data-tool-standing={toolStanding} className="block text-[12px] font-medium leading-4 text-warning">
                            {t(companyToolStandingKey(toolStanding))}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-[12px] leading-4 text-ink-tertiary">{t("company.toolRequired")}</span>
                    </li>
                  );
                })}
              </ul>
              {splitCompanyTools(proposal.tools).optional.length > 0 && (
                <details className="mt-1.5 rounded-lg border border-hairline bg-card px-3 py-2">
                  <summary className="cursor-pointer text-[13px] leading-[18px] text-ink-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
                    {t("company.optionalTools")} · {splitCompanyTools(proposal.tools).optional.length}
                  </summary>
                  <ul className="mt-2 flex flex-col gap-1">
                    {splitCompanyTools(proposal.tools).optional.map((entry) => {
                      const toolStanding = companyToolStanding(entry.slug);
                      return (
                        <li key={entry.slug} className="text-[13px] leading-[18px] text-ink-secondary">
                          {entry.label}
                          {toolStanding && (
                            <span data-tool-standing={toolStanding} className="text-warning">
                              {" · "}{t(companyToolStandingKey(toolStanding))}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </details>
              )}
            </div>
            <div>
              <label htmlFor="company-milestone" className="text-[13px] font-medium leading-[18px] text-ink">{t("company.milestoneLabel")}</label>
              <input id="company-milestone" dir="auto" value={proposal.firstMilestone}
                onChange={(event) => setProposal({ ...proposal, firstMilestone: event.target.value })}
                className="mt-1 w-full rounded-lg border border-hairline bg-inset px-3 py-2 text-[15px] leading-[22px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
            </div>
            {(!proposal.mission.trim() || !proposal.firstMilestone.trim()) && (
              <p className="text-[12px] leading-4 text-ink-tertiary">{t("company.proposalFieldsRequired")}</p>
            )}
            <div className="flex justify-between gap-2">
              <button type="button" className="ui-button touch:min-h-10" onClick={() => setStep("goal")} disabled={starting}>{t("company.back")}</button>
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={() => void accept()} disabled={starting || !proposal.mission.trim() || !proposal.firstMilestone.trim()}>
                {starting ? t("company.accepting") : t("company.acceptProposal")}
              </button>
            </div>
          </div>
        )}

        {step === "folder" && company && pack && (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-[13px] leading-[18px] text-ink-secondary">{t("company.folderIntro")}</p>
            <div>
              <label htmlFor="company-folder" className="text-[13px] font-medium leading-[18px] text-ink">{t("company.folderTitle")}</label>
              <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">{t("company.folderDefault")}</p>
              <p dir="auto" className="mt-1 truncate rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[13px] text-ink" title={folder}>{folder}</p>
              {window.ogb?.pickFolder && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => void pickFolder()}>
                    {t("company.folderChoose")}
                  </button>
                </div>
              )}
              <p className="mt-2 text-[12px] leading-4 text-ink-tertiary">{t("company.folderCustom")}</p>
              <input id="company-folder" dir="auto" value={folder} onChange={(event) => setFolder(event.target.value)}
                className="mt-1 w-full rounded-lg border border-hairline bg-inset px-3 py-2 font-mono text-[13px] leading-[18px] text-ink placeholder:text-ink-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => setStep("connect")} disabled={starting}>
                {t("company.folderSkip")}
              </button>
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={() => void saveFolder()} disabled={starting || !folder.trim()}>
                {starting ? t("company.folderSaving") : t("company.folderContinue")}
              </button>
            </div>
          </div>
        )}

        {step === "connect" && proposal && company && (
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-[13px] leading-[18px] text-ink-secondary">{t("company.connectIntro")}</p>
            {proposal.tools.length === 0 && (
              <p className="text-[13px] leading-[18px] text-ink-secondary">{t("company.noTools")}</p>
            )}
            <ul className="flex flex-col gap-1.5">
              {splitCompanyTools(proposal.tools).required.map(connectRow)}
            </ul>
            {splitCompanyTools(proposal.tools).optional.length > 0 && (
              <details className="rounded-lg border border-hairline bg-card px-3 py-2">
                <summary className="cursor-pointer text-[13px] leading-[18px] text-ink-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
                  {t("company.optionalTools")} · {splitCompanyTools(proposal.tools).optional.length}
                </summary>
                <ul className="mt-2 flex flex-col gap-1.5">
                  {splitCompanyTools(proposal.tools).optional.map(connectRow)}
                </ul>
              </details>
            )}
            <p className="text-[12px] leading-4 text-ink-tertiary">{t("company.connectNote")}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={() => void refreshConnections()}>{t("company.refreshConnections")}</button>
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={() => void startTeam()} disabled={starting}>
                {starting ? (progress || t("company.starting")) : t(requiredConnected ? "company.startTeam" : "company.continueLimited")}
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
              <button type="button" autoFocus className="ui-button ui-button-primary touch:min-h-10"
                onClick={() => { if (onViewOverview) onViewOverview(company); else onClose(); }}>
                {t("company.viewOverview")}
              </button>
              <button type="button" className="ui-button touch:min-h-10" onClick={meetTeam}>{t("company.meetTeam")}</button>
              <button type="button" className="ui-button touch:min-h-10" onClick={openRoom}>{t("company.openRoom")}</button>
              <button type="button" className="ui-button touch:min-h-10" onClick={closeWizard}>{t("company.close")}</button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
