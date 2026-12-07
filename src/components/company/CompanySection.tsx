import { useCallback, useEffect, useState } from "react";
import { Building2, Code, FolderOpen, Users } from "lucide-react";
import type { CompanyRecord } from "../../../shared/company";
import { activeGrants, companyPack } from "@/lib/company";
import { openTeamMeeting } from "@/lib/company-meeting";
import { listCompanies, revokeCompanyConnection } from "@/lib/company-client";
import { t } from "@/lib/i18n";
import { vscodeOpenError } from "@/lib/vscode-open";
import { openThread, useStore } from "@/state/store";
import { useShowThreads } from "@/lib/thread-preferences";
import { CompanyWorkspaceView } from "./CompanyWorkspaceView";
import { CompanyHome } from "./CompanyHome";
import { CommsHub } from "./CommsHub";
import { IntegrationsHub } from "./IntegrationsHub";

function CompanyRow({ company, onChanged, defaultOpenWorkspace, defaultOpenHome, homeFirstDepartmentId }: { company: CompanyRecord; onChanged: (next: CompanyRecord) => void; defaultOpenWorkspace?: boolean; defaultOpenHome?: boolean; homeFirstDepartmentId?: string | null }) {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const [revoking, setRevoking] = useState<string | null>(null);
  const [showWorkspace, setShowWorkspace] = useState(defaultOpenWorkspace ?? false);
  const [showIntegrations, setShowIntegrations] = useState(false);
  const [showComms, setShowComms] = useState(false);
  const [showHome, setShowHome] = useState(defaultOpenHome ?? false);
  useEffect(() => { if (defaultOpenWorkspace) setShowWorkspace(true); }, [defaultOpenWorkspace]);
  useEffect(() => { if (defaultOpenHome) setShowHome(true); }, [defaultOpenHome]);
  const [vscodeError, setVscodeError] = useState("");
  const group = company.groupId ? state.groups.find((candidate) => candidate.id === company.groupId) : undefined;
  const grants = activeGrants(company);
  const openRoom = () => {
    if (!group) return;
    openThread(dispatch, { botId: company.bots[0]?.botId ?? "", threadId: group.threadId }, state, showThreads);
  };
  const revoke = async (app: string) => {
    setRevoking(app);
    try {
      onChanged(await revokeCompanyConnection(company.id, app));
    } catch {
      // The row stays as it was; the grant is still live.
    } finally {
      setRevoking(null);
    }
  };
  return (
    <li className="rounded-xl border border-hairline bg-card px-3 py-2.5">
      <div className="flex items-start gap-2">
        <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-ink/[0.05] text-ink-secondary">
          <Building2 size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-[13px] font-medium leading-[18px] text-ink">{company.name}</p>
          <p className="truncate text-[12px] leading-4 text-ink-secondary">
            {companyPack(company.packId).label} · {company.bots.length > 0
              ? t("company.rosterCount", { count: company.bots.length })
              : t(`company.status.${company.status}`)}
          </p>
          {company.status === "active" && (
            <p className="mt-1 flex items-center gap-1 text-[12px] leading-4 text-ink-tertiary">
              <Users size={12} aria-hidden="true" />
              <span className="truncate">{company.bots.map((entry) => entry.role).join(" · ")}</span>
            </p>
          )}
          {company.workspaceRoot && (
            <p dir="auto" title={company.workspaceRoot} className="mt-1 truncate font-mono text-[12px] leading-4 text-ink-tertiary">
              {company.workspaceRoot}
            </p>
          )}
          {grants.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1">
              {grants.map((grant) => (
                <li key={grant.app} className="flex items-center gap-2 text-[12px] leading-4">
                  <span className="min-w-0 flex-1 truncate text-ink-secondary">
                    {grant.appLabel} · {t("company.grantRoles", { roles: grant.allowedRoles.join(", ") })}
                  </span>
                  <button type="button" className="shrink-0 text-danger hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50"
                    disabled={revoking === grant.app} onClick={() => void revoke(grant.app)}>
                    {t("company.revoke")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {company.status === "active" && group && (
        <div className="mt-2 flex flex-wrap gap-2 ps-9">
          <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={openRoom}>{t("company.openRoom")}</button>
          <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={(event) => openTeamMeeting(group.id, event.currentTarget)}>
            {t("company.meetTeam")}
          </button>
          {company.workspaceRoot && (
            <button type="button" className="ui-button ui-button-sm touch:min-h-10" aria-expanded={showWorkspace}
              onClick={() => setShowWorkspace((current) => !current)}>
              {t("company.workspace")}
            </button>
          )}
          <button type="button" className="ui-button ui-button-sm touch:min-h-10" aria-expanded={showIntegrations}
            onClick={() => setShowIntegrations((current) => !current)}>
            Integrations{company.deployments && company.deployments.length > 0 ? ` (${company.deployments.length})` : ""}
          </button>
          <button type="button" className="ui-button ui-button-sm touch:min-h-10" aria-expanded={showHome}
            onClick={() => setShowHome((current) => !current)}>
            Company home
          </button>
          <button type="button" className="ui-button ui-button-sm touch:min-h-10" aria-expanded={showComms}
            onClick={() => setShowComms((current) => !current)}>
            Comms
          </button>
        </div>
      )}
      {showHome && (
        <div className="mt-3 border-t border-hairline pt-3">
          <CompanyHome company={company} focusDepartmentId={homeFirstDepartmentId} onOpenChat={openRoom} />
        </div>
      )}
      {showComms && (
        <div className="mt-3 border-t border-hairline pt-3">
          <CommsHub company={company} />
        </div>
      )}
      {showIntegrations && (
        <div className="mt-3 border-t border-hairline pt-3">
          <IntegrationsHub company={company} onChanged={onChanged} />
        </div>
      )}
      {company.workspaceRoot && showWorkspace && (
        <div className="mt-3 border-t border-hairline pt-3">
          <CompanyWorkspaceView company={company} onChanged={onChanged} />
        </div>
      )}
      {company.workspaceRoot && window.ogb?.openFolder && (
        <div className="mt-2 flex flex-wrap gap-2 ps-9">
          <button type="button" className="ui-button ui-button-sm touch:min-h-10"
            onClick={() => void window.ogb?.openFolder?.(company.workspaceRoot!)}>
            <FolderOpen size={14} aria-hidden="true" />{t("company.openFolder")}
          </button>
          {window.ogb?.openInVsCode && (
            <button type="button" className="ui-button ui-button-sm touch:min-h-10"
              onClick={async () => {
                setVscodeError("");
                const result = await window.ogb?.openInVsCode?.(company.workspaceRoot!);
                if (result) setVscodeError(vscodeOpenError(result, t));
              }}>
              <Code size={14} aria-hidden="true" />{t("company.openInVsCode")}
            </button>
          )}
        </div>
      )}
      {vscodeError && <p role="alert" className="mt-2 ps-9 text-[12px] leading-4 text-danger">{vscodeError}</p>}
    </li>
  );
}

/** Home's companies: each one, its roster, its shared connections with
 * revoke, and its room. */
export function CompanySection({ refreshKey, openWorkspaceCompanyId, openHomeCompanyId, openHomeFirstDepartmentId }: { refreshKey: number; openWorkspaceCompanyId?: string | null; openHomeCompanyId?: string | null; openHomeFirstDepartmentId?: string | null }) {
  const [companies, setCompanies] = useState<CompanyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try {
      setCompanies(await listCompanies());
    } catch {
      setCompanies([]);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);
  const replace = useCallback((next: CompanyRecord) => {
    setCompanies((current) => current.map((entry) => (entry.id === next.id ? next : entry)));
  }, []);
  if (loading || companies.length === 0) return null;
  return (
    <section data-home-section="companies" aria-label={t("company.sectionTitle")}>
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("company.sectionTitle")}</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {companies.map((company) => <CompanyRow key={company.id} company={company} onChanged={replace} defaultOpenWorkspace={openWorkspaceCompanyId === company.id} defaultOpenHome={openHomeCompanyId === company.id} homeFirstDepartmentId={openHomeCompanyId === company.id ? openHomeFirstDepartmentId : null} />)}
      </ul>
    </section>
  );
}
