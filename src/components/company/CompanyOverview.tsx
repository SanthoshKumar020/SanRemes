import { useEffect, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent } from "react";
import { Activity, Check, Code, FolderOpen, Hand, MessageSquarePlus, PlugZap, Users } from "lucide-react";
import type { CompanyRecord, CompanyTool } from "../../../shared/company";
import {
  activeGrants,
  companyNextAction,
  companyPack,
  companyToolStanding,
  companyToolStandingKey,
  coordinatorEntry,
  defaultWorkspaceDisplay,
  grantForApp,
  missingRequiredTools,
  openToolRequests,
  toolRequestText,
  toolRoles,
  workspaceFolderNeeded,
} from "@/lib/company";
import { openTeamMeeting } from "@/lib/company-meeting";
import { connectAppUrl, grantCompanyConnection, resolveToolRequest, revokeCompanyConnection, updateCompany } from "@/lib/company-client";
import { preloadConnectedApps } from "@/lib/connected-apps";
import { reserveConnectionPage } from "@/lib/connector-oauth";
import { applyCompanyConnectionRead, connectFreeMcpTool, freeMcpTool, readCompanyConnections, type FreeMcpServer } from "@/lib/free-mcp";
import { CONNECT_POLL_MS, connectPollVerdict, connectorStanding, connectorStandingLabel, justConnectedMessage, mergeInventoryRead, type InventoryReadState } from "@/lib/connector-status";
import { listWorkspaceProposals } from "@/lib/company-client";
import { memberLiveStatus } from "@/lib/team-meeting";
import { relativeTime } from "@/lib/memory";
import { t } from "@/lib/i18n";
import { api, openThread, useStore } from "@/state/store";
import { useShowThreads } from "@/lib/thread-preferences";
import { CompanyWorkspaceView } from "./CompanyWorkspaceView";
import { GrowthPanel } from "./GrowthPanel";
import { CompanyWizard } from "./CompanyWizard";

const STATUS_DOT: Record<string, string> = {
  working: "bg-success",
  waiting: "bg-warning",
  held: "bg-ink-tertiary",
  idle: "bg-ink-tertiary",
  unavailable: "bg-danger",
};

/** One company's home: mission, team status, connections, blockers, folder,
 * and the actions that move it — meet the team, assign work, view activity.
 * Detail stays folded until asked for; one next action leads. */
export function CompanyOverview({ company, onChanged }: { company: CompanyRecord; onChanged: (next: CompanyRecord) => void }) {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const [assignText, setAssignText] = useState("");
  const [assignSent, setAssignSent] = useState(false);
  const [assignError, setAssignError] = useState("");
  const [showActivity, setShowActivity] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [binding, setBinding] = useState(false);
  const [folderError, setFolderError] = useState("");
  const [inventoryConnected, setInventoryConnected] = useState<Record<string, boolean>>({});
  const [connectingTools, setConnectingTools] = useState<ReadonlySet<string>>(new Set());
  const [awaitingTools, setAwaitingTools] = useState<ReadonlySet<string>>(new Set());
  const [awaitingAdvancedTools, setAwaitingAdvancedTools] = useState<ReadonlySet<string>>(new Set());
  const [toolFailures, setToolFailures] = useState<Record<string, string>>({});
  const [skippedTools, setSkippedTools] = useState<ReadonlySet<string>>(new Set());
  const [justConnected, setJustConnected] = useState("");
  const [blockerBusy, setBlockerBusy] = useState<string | null>(null);
  const [blockerError, setBlockerError] = useState("");
  const inventoryRef = useRef<InventoryReadState>({ seq: 0, connected: {} });
  const readSeqRef = useRef(0);
  const grantingRef = useRef(new Set<string>());
  const [pendingChanges, setPendingChanges] = useState(0);
  const [resuming, setResuming] = useState(false);
  useEffect(() => {
    if (!company.workspaceRoot) { setPendingChanges(0); return; }
    let cancelled = false;
    listWorkspaceProposals(company.id)
      .then((proposals) => { if (!cancelled) setPendingChanges(proposals.filter((one) => one.status === "pending").length); })
      .catch(() => { if (!cancelled) setPendingChanges(0); });
    return () => { cancelled = true; };
  }, [company.id, company.workspaceRoot, showActivity]);

  const group = company.groupId ? state.groups.find((candidate) => candidate.id === company.groupId) : undefined;
  const coordinator = coordinatorEntry(company);
  const coordinatorBot = coordinator ? state.bots.find((bot) => bot.id === coordinator.botId) : undefined;
  const blockers = openToolRequests(company);
  const grants = activeGrants(company);
  const next = companyNextAction(company);
  const folderNeeded = workspaceFolderNeeded(company.packId);
  const canAssign = company.status === "active" && Boolean(group && coordinator);

  const nextText = next.kind === "needs-you" ? t("company.nextAction.needsYou")
    : next.kind === "finish-setup" ? t("company.nextAction.finishSetup")
    : next.kind === "bind-folder" ? t("company.nextAction.bindFolder")
    : next.kind === "connect-required" ? t("company.nextAction.connectRequired", { app: next.tool.label })
    : t("company.nextAction.meetTeam");

  const openRoom = () => {
    if (!group) return;
    openThread(dispatch, { botId: coordinator?.botId ?? "", threadId: group.threadId }, state, showThreads);
  };

  const meetTeam = (event: ReactMouseEvent<HTMLElement>) => {
    if (group) openTeamMeeting(group.id, event.currentTarget);
  };

  /** Assign work through the room's existing send path, addressed to the
   * Coordinator, who splits it across the team. */
  const assign = (event: FormEvent) => {
    event.preventDefault();
    const text = assignText.trim();
    if (!text || !group || !coordinator) return;
    const name = coordinatorBot?.name ?? coordinator.role;
    setAssignError("");
    dispatch({
      type: "sendGroup",
      groupId: group.id,
      text: text.toLowerCase().startsWith(`@${name.toLowerCase()}`) ? text : `@${name} ${text}`,
      mentions: [coordinator.botId],
      threadId: group.threadId,
      onError: () => { setAssignSent(false); setAssignError(t("teamMeeting.sendError")); },
    });
    setAssignText("");
    setAssignSent(true);
  };

  const bindDefaultFolder = async () => {
    setBinding(true);
    setFolderError("");
    try {
      onChanged(await updateCompany(company.id, { workspaceRoot: defaultWorkspaceDisplay(company.id, company.name) }));
    } catch (cause) {
      setFolderError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBinding(false);
    }
  };

  /** A blocked bot's request, answered where it is shown: connect opens the
   * app's own sign-in, fallback and skip free the bot another way. */
  const resolveBlocker = async (requestId: string, app: string, decision: "connect" | "fallback" | "skip") => {
    setBlockerBusy(`${requestId}:${decision}`);
    setBlockerError("");
    const launch = decision === "connect" && freeMcpTool(app) ? reserveConnectionPage() : null;
    try {
      if (launch) {
        await connectFreeMcpTool(app, { api, open: (url) => launch.open(url) });
        await readInventory().catch(() => null);
      } else if (decision === "connect") {
        window.open(await connectAppUrl(app), "_blank", "noopener");
      }
      onChanged(await resolveToolRequest(company.id, requestId, { decision }));
    } catch (cause) {
      setBlockerError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      launch?.cancel();
      setBlockerBusy(null);
    }
  };

  const openWorkspace = () => {
    setShowActivity(true);
    requestAnimationFrame(() => document.getElementById(`company-activity-${company.id}`)?.scrollIntoView({ block: "start" }));
  };

  const revoke = async (app: string) => {
    setRevoking(app);
    try {
      onChanged(await revokeCompanyConnection(company.id, app));
    } catch {
      // The grant stays listed; it is still live.
    } finally {
      setRevoking(null);
    }
  };

  const missingTools = company.status === "active"
    ? missingRequiredTools(company).filter((entry) => !skippedTools.has(entry.slug))
    : [];

  const readInventory = async (): Promise<{ connected: Record<string, boolean>; flipped: string[] } | null> => {
    const seq = ++readSeqRef.current;
    const read = await readCompanyConnections(
      company.proposal.tools,
      () => preloadConnectedApps(true),
      async () => ((await api<{ servers?: FreeMcpServer[] }>("/api/mcp/servers")).servers ?? []),
    );
    if (!read) return null;
    const next = applyCompanyConnectionRead(inventoryRef.current.connected, read);
    const merged = mergeInventoryRead(inventoryRef.current, seq, next);
    inventoryRef.current = merged.state;
    if (!merged.applied) return { connected: merged.state.connected, flipped: [] };
    if (merged.flipped.length > 0) {
      setJustConnected(justConnectedMessage(merged.flipped.map(
        (slug) => company.proposal.tools.find((entry) => entry.slug === slug)?.label ?? slug,
      )));
    }
    setInventoryConnected(merged.state.connected);
    return { connected: merged.state.connected, flipped: merged.flipped };
  };

  useEffect(() => {
    if (company.status !== "active") return;
    void readInventory().catch(() => {});
    const onReturn = () => {
      if (document.visibilityState === "visible") void readInventory().catch(() => {});
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [company.id, company.status]);

  useEffect(() => {
    if (!justConnected) return;
    const timer = setTimeout(() => setJustConnected(""), 6_000);
    return () => clearTimeout(timer);
  }, [justConnected]);

  const grantTool = async (entry: CompanyTool, announce = true) => {
    if (grantingRef.current.has(entry.slug)) return;
    grantingRef.current.add(entry.slug);
    try {
      const next = await grantCompanyConnection(company.id, {
        app: entry.slug,
        appLabel: entry.label,
        allowedRoles: toolRoles(companyPack(company.packId), entry.slug),
      });
      setToolFailures((current) => {
        if (!(entry.slug in current)) return current;
        const copy = { ...current };
        delete copy[entry.slug];
        return copy;
      });
      if (announce) setJustConnected(justConnectedMessage([entry.label]));
      onChanged(next);
    } finally {
      grantingRef.current.delete(entry.slug);
    }
  };

  /** One click per missing tool: already connected (either inventory) grants
   *  at once; otherwise the free MCP route where one exists, else the Apps
   *  sign-in, and the inventories are watched. The Apps route is the
   *  advanced secondary for free tools. */
  const connectTool = async (entry: CompanyTool, advanced = false) => {
    setConnectingTools((current) => new Set(current).add(entry.slug));
    setSkippedTools((current) => {
      if (!current.has(entry.slug)) return current;
      const next = new Set(current);
      next.delete(entry.slug);
      return next;
    });
    const launch = !advanced && freeMcpTool(entry.slug) && !inventoryConnected[entry.slug]
      ? reserveConnectionPage()
      : null;
    try {
      if (inventoryConnected[entry.slug]) {
        await grantTool(entry);
        return;
      }
      if (launch) {
        await connectFreeMcpTool(entry.slug, { api, open: (url) => launch.open(url) });
        const read = await readInventory().catch(() => null);
        if (read?.connected[entry.slug]) await grantTool(entry, !(read.flipped.includes(entry.slug)));
        else setAwaitingTools((current) => new Set(current).add(entry.slug));
        return;
      }
      const url = await connectAppUrl(entry.slug);
      window.open(url, "_blank", "noopener");
      setAwaitingTools((current) => new Set(current).add(entry.slug));
      if (advanced) setAwaitingAdvancedTools((current) => new Set(current).add(entry.slug));
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      setToolFailures((current) => ({ ...current, [entry.slug]: t("company.toolConnectFailed", { app: entry.label, reason }) }));
    } finally {
      launch?.cancel();
      setConnectingTools((current) => {
        const next = new Set(current);
        next.delete(entry.slug);
        return next;
      });
    }
  };

  const pollRef = useRef(new Map<string, { tries: number; failures: number }>());
  const awaitingRef = useRef(awaitingTools);
  awaitingRef.current = awaitingTools;
  const hasAwaiting = awaitingTools.size > 0;
  useEffect(() => {
    if (!hasAwaiting) return;
    let stopped = false;
    let checking = false;
    const check = () => {
      if (checking) return;
      checking = true;
      const watched = [...awaitingRef.current];
      void readInventory()
        .then(async (read) => {
          if (stopped) return;
          const settled: string[] = [];
          for (const slug of watched) {
            const entry = company.proposal.tools.find((tool) => tool.slug === slug);
            if (!entry) continue;
            const poll = pollRef.current.get(slug) ?? { tries: 0, failures: 0 };
            poll.tries += 1;
            poll.failures = read === null ? poll.failures + 1 : 0;
            pollRef.current.set(slug, poll);
            const verdict = connectPollVerdict({ connected: read?.connected[slug] === true, tries: poll.tries, failures: poll.failures });
            if (verdict === "waiting") continue;
            settled.push(slug);
            pollRef.current.delete(slug);
            if (verdict === "connected") {
              await grantTool(entry, !(read?.flipped.includes(slug) ?? false));
            } else {
              setToolFailures((current) => ({
                ...current,
                [slug]: t(verdict === "unreachable" ? "company.connectUnreachable" : "company.connectTimedOut", { app: entry.label }),
              }));
            }
          }
          if (settled.length > 0) {
            const drop = (current: ReadonlySet<string>) => {
              const remaining = new Set(current);
              for (const slug of settled) remaining.delete(slug);
              return remaining;
            };
            setAwaitingTools(drop);
            setAwaitingAdvancedTools(drop);
          }
        })
        .catch(() => {
          if (stopped) return;
          const settled: string[] = [];
          for (const slug of watched) {
            const entry = company.proposal.tools.find((tool) => tool.slug === slug);
            if (!entry) continue;
            const poll = pollRef.current.get(slug) ?? { tries: 0, failures: 0 };
            poll.tries += 1;
            poll.failures += 1;
            pollRef.current.set(slug, poll);
            if (connectPollVerdict({ connected: false, tries: poll.tries, failures: poll.failures }) === "unreachable") {
              settled.push(slug);
              pollRef.current.delete(slug);
              setToolFailures((current) => ({ ...current, [slug]: t("company.connectUnreachable", { app: entry.label }) }));
            }
          }
          if (settled.length > 0) {
            const drop = (current: ReadonlySet<string>) => {
              const remaining = new Set(current);
              for (const slug of settled) remaining.delete(slug);
              return remaining;
            };
            setAwaitingTools(drop);
            setAwaitingAdvancedTools(drop);
          }
        })
        .finally(() => { checking = false; });
    };
    const timer = setInterval(check, CONNECT_POLL_MS);
    const onReturn = () => {
      if (document.visibilityState === "visible") check();
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAwaiting]);

  return (
    <div data-company-overview={company.id} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-ink/[0.04] px-3 py-2">
        <p role="status" className="min-w-0 flex-1 text-[13px] font-medium leading-[18px] text-ink">{nextText}</p>
        {next.kind === "finish-setup" && company.bots.length === 0 && (
          <button type="button" className="ui-button ui-button-sm ui-button-primary touch:min-h-10" onClick={() => setResuming(true)}>
            {t("company.finishSetup")}
          </button>
        )}
        {next.kind === "bind-folder" && (
          <button type="button" className="ui-button ui-button-sm ui-button-primary touch:min-h-10" disabled={binding} onClick={() => void bindDefaultFolder()}>
            {binding ? t("company.bindingFolder") : t("company.folderUseDefault")}
          </button>
        )}
      </div>

      {justConnected && (
        <p role="status" className="flex items-center gap-1.5 rounded-lg border border-success/40 bg-success/5 px-3 py-2 text-[13px] font-medium leading-[18px] text-success">
          <Check size={14} aria-hidden="true" />{justConnected}
        </p>
      )}

      {missingTools.length > 0 && (
        <section aria-label={t("company.missingToolsTitle")} data-missing-tools className="rounded-xl border border-warning/40 bg-warning/5 px-3 py-2.5">
          <h3 className="flex items-center gap-1.5 text-[13px] font-semibold leading-[18px] text-ink">
            <PlugZap size={14} aria-hidden="true" className="text-warning" />{t("company.missingToolsTitle")}
          </h3>
          <p className="mt-0.5 text-[12px] leading-4 text-ink-secondary">{t("company.missingToolsBody")}</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {missingTools.map((entry) => {
              const failure = toolFailures[entry.slug];
              const standing = failure
                ? { state: "needs-attention" as const, reason: failure }
                : connectorStanding({ busy: connectingTools.has(entry.slug) || awaitingTools.has(entry.slug), status: { connected: inventoryConnected[entry.slug] === true } });
              const toolStanding = companyToolStanding(entry.slug);
              return (
                <li key={entry.slug} className="flex flex-col gap-1 rounded-lg border border-hairline bg-card px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-[13px] font-medium leading-[18px] text-ink">
                      {entry.label}
                      <span className="block text-[12px] font-normal leading-4 text-ink-secondary">{t("company.toolRequired")}</span>
                      {toolStanding && !inventoryConnected[entry.slug] && (
                        <span data-tool-standing={toolStanding} className="block text-[12px] font-medium leading-4 text-warning">
                          {t(companyToolStandingKey(toolStanding))}
                        </span>
                      )}
                    </span>
                    <span data-connector-state={standing.state} title={standing.reason}
                      className={`shrink-0 text-[12px] font-medium leading-4 ${standing.state === "connected" ? "text-success" : standing.state === "needs-attention" ? "text-warning" : "text-ink-secondary"}`}>
                      {connectorStandingLabel(standing.state)}
                    </span>
                    <button type="button" data-connect-path={freeMcpTool(entry.slug) ? "free-mcp" : "apps"}
                      className="ui-button ui-button-sm ui-button-primary shrink-0 touch:min-h-10"
                      disabled={connectingTools.has(entry.slug)}
                      onClick={() => void connectTool(entry, awaitingAdvancedTools.has(entry.slug))}>
                      {connectingTools.has(entry.slug)
                        ? t("company.connecting")
                        : awaitingTools.has(entry.slug)
                          ? t("connectors.card.openAgain")
                          : failure
                            ? t("connectors.action.retry")
                            : inventoryConnected[entry.slug]
                              ? t("company.addToolToCompany", { app: entry.label })
                              : freeMcpTool(entry.slug)
                                ? t("company.connectFree", { app: entry.label })
                                : t("company.connectTool", { app: entry.label })}
                    </button>
                    <button type="button" className="ui-button ui-button-sm shrink-0 touch:min-h-10"
                      onClick={() => setSkippedTools((current) => new Set(current).add(entry.slug))}>
                      {t("company.toolSkip")}
                    </button>
                  </div>
                  {failure && <p role="alert" className="text-[12px] leading-4 text-danger">{failure}</p>}
                  {freeMcpTool(entry.slug) && !inventoryConnected[entry.slug] && (
                    <button type="button" data-connect-path="advanced" className="ui-button ui-button-sm self-start touch:min-h-10"
                      disabled={connectingTools.has(entry.slug)}
                      onClick={() => void connectTool(entry, true)}>
                      {t("company.connectAdvanced", { app: entry.label })}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div data-company-ctas className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <button type="button" className="ui-button ui-button-lg ui-button-primary touch:min-h-12" disabled={!group} onClick={meetTeam}>
          <Users size={16} aria-hidden="true" />{t("company.meetTeam")}
        </button>
        <button type="button" className="ui-button ui-button-lg touch:min-h-12" disabled={!canAssign}
          onClick={() => document.getElementById(`company-assign-${company.id}`)?.focus()}>
          <MessageSquarePlus size={16} aria-hidden="true" />{t("company.assignWork")}
        </button>
        <button type="button" className="ui-button ui-button-lg touch:min-h-12" aria-expanded={showActivity}
          onClick={() => setShowActivity((current) => !current)}>
          <Activity size={16} aria-hidden="true" />{t(showActivity ? "company.hideActivity" : "company.viewActivity")}
        </button>
        <button type="button" className="ui-button ui-button-lg touch:min-h-12" onClick={openWorkspace}>
          <FolderOpen size={16} aria-hidden="true" />{t("company.workspaceCta")}
          {pendingChanges > 0 && <span className="rounded-full bg-warning/15 px-1.5 py-px text-[12px] font-semibold text-warning">{pendingChanges}</span>}
        </button>
        <button type="button" className="ui-button ui-button-sm touch:min-h-10" disabled={!group} onClick={openRoom}>
          {t("company.openRoom")}
        </button>
      </div>

      {pendingChanges > 0 && (
        <section aria-label={t("workspace.proposals")} className="rounded-xl border border-warning/40 bg-warning/5 px-3 py-2.5">
          <p className="text-[13px] font-medium leading-[18px] text-ink">{t("company.pendingChanges", { count: pendingChanges })}</p>
          <button type="button" className="ui-button ui-button-sm ui-button-primary mt-2 touch:min-h-10"
            onClick={() => {
              setShowActivity(true);
              requestAnimationFrame(() => document.getElementById(`company-activity-${company.id}`)?.scrollIntoView({ block: "start" }));
            }}>
            {t("company.reviewChanges")}
          </button>
        </section>
      )}

      <div>
        <p className="text-[12px] font-medium leading-4 text-ink-tertiary">{t("company.goalTitle")}</p>
        <p dir="auto" className="mt-0.5 text-[13px] leading-[18px] text-ink">{company.goal}</p>
        <p className="mt-2 text-[12px] font-medium leading-4 text-ink-tertiary">{t("company.missionLabel")}</p>
        <p dir="auto" className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{company.proposal.mission}</p>
        <p className="mt-2 text-[12px] font-medium leading-4 text-ink-tertiary">{t("company.milestoneLabel")}</p>
        <p dir="auto" className="mt-0.5 text-[13px] leading-[18px] text-ink-secondary">{company.proposal.firstMilestone}</p>
        <p className="mt-2 text-[12px] leading-4 text-ink-tertiary">
          {companyPack(company.packId).label} · {t(`company.status.${company.status}`)}
        </p>
      </div>

      {blockers.length > 0 && (
        <section aria-label={t("company.needsYou")} className="rounded-xl border border-warning/40 bg-warning/5 px-3 py-2.5">
          <h3 className="flex items-center gap-1.5 text-[13px] font-semibold leading-[18px] text-ink">
            <Hand size={14} aria-hidden="true" className="text-warning" />{t("company.needsYou")}
          </h3>
          <ul className="mt-1.5 flex flex-col gap-2">
            {blockers.map((request) => (
              <li key={request.id} data-blocker={request.id} className="rounded-lg border border-hairline bg-card px-3 py-2">
                <p dir="auto" className="text-[13px] leading-[18px] text-ink-secondary">
                  {toolRequestText(request.appLabel, request.purpose)}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" data-connect-path={freeMcpTool(request.app) ? "free-mcp" : "apps"}
                    className="ui-button ui-button-sm ui-button-primary touch:min-h-10"
                    disabled={blockerBusy !== null}
                    onClick={() => void resolveBlocker(request.id, request.app, "connect")}>
                    {blockerBusy === `${request.id}:connect`
                      ? t("company.connecting")
                      : freeMcpTool(request.app)
                        ? t("company.connectFree", { app: request.appLabel })
                        : t("company.toolRequestConnect", { app: request.appLabel })}
                  </button>
                  <button type="button" className="ui-button ui-button-sm touch:min-h-10"
                    disabled={blockerBusy !== null}
                    onClick={() => void resolveBlocker(request.id, request.app, "fallback")}>
                    {t("company.toolRequestFallbackAction")}
                  </button>
                  <button type="button" className="ui-button ui-button-sm touch:min-h-10"
                    disabled={blockerBusy !== null}
                    onClick={() => void resolveBlocker(request.id, request.app, "skip")}>
                    {t("company.toolRequestSkip")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {blockerError && <p role="alert" className="mt-2 text-[12px] leading-4 text-danger">{blockerError}</p>}
        </section>
      )}

      <section aria-label={t("company.teamLabel")}>
        <h3 className="text-[13px] font-medium leading-[18px] text-ink">{t("company.teamLabel")}</h3>
        {company.bots.length === 0 ? (
          <div className="mt-1 flex flex-col items-start gap-2">
            <p className="text-[13px] leading-[18px] text-ink-secondary">{t("company.teamEmpty")}</p>
            {group ? (
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={meetTeam}>
                <Users size={14} aria-hidden="true" />{t("company.meetTeam")}
              </button>
            ) : company.bots.length === 0 && (
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={() => setResuming(true)}>
                {t("company.finishSetup")}
              </button>
            )}
          </div>
        ) : (
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {company.bots.map((entry) => {
              const bot = state.bots.find((candidate) => candidate.id === entry.botId);
              const status = bot && group ? memberLiveStatus(bot, group) : "unavailable";
              const focus = company.proposal.roles.find((role) => role.role === entry.role)?.focus;
              return (
                <li key={entry.botId} className="min-w-0 rounded-xl border border-hairline bg-card px-3 py-2">
                  <p className="flex items-center gap-1.5 text-[13px] font-medium leading-[18px] text-ink">
                    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${STATUS_DOT[status]}`} />
                    <span className="truncate">{entry.role}</span>
                    <span className="shrink-0 text-[12px] font-normal leading-4 text-ink-secondary">{t(`teamMeeting.status.${status}`)}</span>
                  </p>
                  {focus && <p className="mt-0.5 text-[12px] leading-4 text-ink-tertiary">{focus}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {folderNeeded && (
        <section aria-label={t("company.folderLabel")}>
          <h3 className="text-[13px] font-medium leading-[18px] text-ink">{t("company.folderLabel")}</h3>
          {company.workspaceRoot ? (
            <>
              <p dir="auto" title={company.workspaceRoot} className="mt-1 truncate font-mono text-[12px] leading-4 text-ink-secondary">{company.workspaceRoot}</p>
              {company.bots.length > 0 && (
                <p data-folder-presence className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-4 text-ink-secondary">
                  <span className="font-medium text-ink-tertiary">{t("company.inFolder")}</span>
                  {company.bots.map((entry) => {
                    const bot = state.bots.find((candidate) => candidate.id === entry.botId);
                    const status = bot && group ? memberLiveStatus(bot, group) : "unavailable";
                    return (
                      <span key={entry.botId} className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className={`size-2 rounded-full ${STATUS_DOT[status]}`} />
                        {entry.role} · {t(`teamMeeting.status.${status}`)}
                      </span>
                    );
                  })}
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {window.ogb?.openFolder && (
                  <button type="button" className="ui-button ui-button-sm touch:min-h-10"
                    onClick={() => void window.ogb?.openFolder?.(company.workspaceRoot!)}>
                    <FolderOpen size={14} aria-hidden="true" />{t("company.openFolder")}
                  </button>
                )}
                {window.ogb?.openInVsCode && (
                  <button type="button" className="ui-button ui-button-sm touch:min-h-10"
                    onClick={async () => {
                      setFolderError("");
                      const result = await window.ogb?.openInVsCode?.(company.workspaceRoot!);
                      if (result && result !== "opened") setFolderError(t("workspace.vscodeFailed"));
                    }}>
                    <Code size={14} aria-hidden="true" />{t("company.openInVsCode")}
                  </button>
                )}
                {window.ogb?.openInCursor && (
                  <button type="button" className="ui-button ui-button-sm touch:min-h-10"
                    onClick={async () => {
                      setFolderError("");
                      const result = await window.ogb?.openInCursor?.(company.workspaceRoot!);
                      if (result && result !== "opened") setFolderError(t("workspace.cursorFailed"));
                    }}>
                    <Code size={14} aria-hidden="true" />{t("company.openInCursor")}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="mt-1 text-[13px] leading-[18px] text-ink-secondary">{t("company.workspaceUnbound")}</p>
              <p dir="auto" className="mt-1 truncate font-mono text-[12px] leading-4 text-ink-tertiary">{defaultWorkspaceDisplay(company.id, company.name)}</p>
              <button type="button" className="ui-button ui-button-sm mt-2 touch:min-h-10" disabled={binding} onClick={() => void bindDefaultFolder()}>
                {binding ? t("company.bindingFolder") : t("company.folderUseDefault")}
              </button>
            </>
          )}
          {folderError && <p role="alert" className="mt-2 text-[12px] leading-4 text-danger">{folderError}</p>}
        </section>
      )}

      {grants.length === 0 && missingTools.length === 0 && company.proposal.tools.length > 0 && (
        <section aria-label={t("company.connections")} data-no-connections className="rounded-xl border border-hairline bg-card px-3 py-2.5">
          <p className="text-[13px] leading-[18px] text-ink-secondary">{t("company.noConnections")}</p>
          <button type="button" data-connect-path={freeMcpTool(company.proposal.tools[0]!.slug) ? "free-mcp" : "apps"}
            className="ui-button ui-button-primary mt-2 touch:min-h-10"
            disabled={connectingTools.has(company.proposal.tools[0]!.slug)}
            onClick={() => void connectTool(company.proposal.tools[0]!)}>
            <PlugZap size={14} aria-hidden="true" />
            {connectingTools.has(company.proposal.tools[0]!.slug)
              ? t("company.connecting")
              : freeMcpTool(company.proposal.tools[0]!.slug)
                ? t("company.connectFree", { app: company.proposal.tools[0]!.label })
                : t("company.connectTool", { app: company.proposal.tools[0]!.label })}
          </button>
        </section>
      )}

      <details className="rounded-xl border border-hairline bg-card px-3 py-2">
        <summary className="cursor-pointer text-[13px] font-medium leading-[18px] text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
          {t("company.connections")} · {grants.length}/{company.proposal.tools.length}
        </summary>
        {company.proposal.tools.length === 0 && (
          <p className="mt-2 text-[13px] leading-[18px] text-ink-secondary">{t("company.connectionsEmpty")}</p>
        )}
        <ul className="mt-2 flex flex-col gap-1.5">
          {company.proposal.tools.map((entry) => {
            const grant = grantForApp(company, entry.slug);
            const inventory = inventoryConnected[entry.slug] === true;
            const toolStanding = grant || inventory ? null : companyToolStanding(entry.slug);
            return (
              <li key={entry.slug} className="flex items-center gap-2 text-[12px] leading-4">
                <span className="min-w-0 flex-1 truncate text-ink-secondary">
                  {entry.label} · {t(entry.required ? "company.toolRequired" : "company.toolOptional")}
                  {toolStanding && (
                    <span data-tool-standing={toolStanding} className="text-warning">
                      {" · "}{t(companyToolStandingKey(toolStanding))}
                    </span>
                  )}
                  {grant ? ` · ${t("company.grantRoles", { roles: grant.allowedRoles.join(", ") })}` : ""}
                </span>
                {grant ? (
                  <>
                    <span className="shrink-0 font-medium text-success">{t("company.connected")}</span>
                    <button type="button" className="shrink-0 text-danger hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
                      disabled={revoking === grant.app} onClick={() => void revoke(grant.app)}>
                      {t("company.revoke")}
                    </button>
                  </>
                ) : (
                  <>
                    <span data-connector-state={inventory ? "connected" : "ready"}
                      className={`shrink-0 ${inventory ? "font-medium text-success" : "text-ink-tertiary"}`}>
                      {inventory ? t("company.connected") : t("company.notConnected")}
                    </span>
                    <button type="button" data-connect-path={freeMcpTool(entry.slug) ? "free-mcp" : "apps"}
                      className="shrink-0 font-medium text-accent-text hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
                      disabled={connectingTools.has(entry.slug)} onClick={() => void connectTool(entry, awaitingAdvancedTools.has(entry.slug))}>
                      {connectingTools.has(entry.slug) ? t("company.connecting") : awaitingTools.has(entry.slug) ? t("connectors.card.openAgain") : toolFailures[entry.slug] ? t("connectors.action.retry") : inventory ? t("company.addToolToCompany", { app: entry.label }) : freeMcpTool(entry.slug) ? t("company.connectFree", { app: entry.label }) : t("connectors.action.connect")}
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </details>

      <form onSubmit={assign}>
        <label htmlFor={`company-assign-${company.id}`} className="text-[13px] font-medium leading-[18px] text-ink">{t("company.assignWork")}</label>
        {canAssign ? (
          <>
            <div className="mt-1 flex gap-2">
              <input id={`company-assign-${company.id}`} dir="auto" value={assignText} autoComplete="off"
                placeholder={t("company.assignPlaceholder")} onChange={(event) => { setAssignText(event.target.value); setAssignSent(false); }}
                className="min-w-0 flex-1 rounded-lg border border-hairline bg-inset px-3 py-2 text-[15px] leading-[22px] text-ink placeholder:text-ink-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus" />
              <button type="submit" disabled={!assignText.trim()} className="ui-button shrink-0 touch:min-h-10">{t("company.assignSend")}</button>
            </div>
            {assignSent && <p role="status" className="mt-1.5 text-[12px] leading-4 text-ink-secondary">{t("company.assignSent")}</p>}
            {assignError && <p role="alert" className="mt-1.5 text-[12px] leading-4 text-danger">{assignError}</p>}
          </>
        ) : (
          <div className="mt-1 flex flex-col items-start gap-2">
            <p className="text-[13px] leading-[18px] text-ink-secondary">{t("company.assignUnavailable")}</p>
            {company.status !== "active" && company.bots.length === 0 && (
              <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={() => setResuming(true)}>
                {t("company.finishSetup")}
              </button>
            )}
          </div>
        )}
      </form>

      <GrowthPanel />

      {showActivity && (
        <div id={`company-activity-${company.id}`} className="border-t border-hairline pt-3">
          {company.audit.length === 0 && !company.workspaceRoot ? (
            <div className="flex flex-col items-start gap-2">
              <p className="text-[13px] leading-[18px] text-ink-secondary">{t("company.activityEmpty")}</p>
              {canAssign ? (
                <button type="button" className="ui-button ui-button-primary touch:min-h-10"
                  onClick={() => document.getElementById(`company-assign-${company.id}`)?.focus()}>
                  <MessageSquarePlus size={14} aria-hidden="true" />{t("company.assignWork")}
                </button>
              ) : company.status !== "active" && company.bots.length === 0 ? (
                <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={() => setResuming(true)}>
                  {t("company.finishSetup")}
                </button>
              ) : group ? (
                <button type="button" className="ui-button ui-button-primary touch:min-h-10" onClick={meetTeam}>
                  <Users size={14} aria-hidden="true" />{t("company.meetTeam")}
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {company.workspaceRoot && (
                <CompanyWorkspaceView company={company} onChanged={onChanged} />
              )}
              {company.audit.length > 0 && (
                <ul className="mt-3 flex flex-col gap-1">
                  {[...company.audit].slice(-8).reverse().map((entry, index) => (
                    <li key={`${entry.at}-${index}`} dir="auto" className="text-[12px] leading-4 text-ink-secondary">
                      {entry.detail} · {relativeTime(entry.at)}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
      {resuming && (
        <CompanyWizard
          resumeCompany={company}
          onClose={() => setResuming(false)}
          onStarted={(next) => { onChanged(next); }}
          onViewOverview={(next) => { onChanged(next); setResuming(false); }}
        />
      )}
    </div>
  );
}
