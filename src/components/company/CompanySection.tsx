import { useCallback, useEffect, useRef, useState } from "react";
import { Building2, ChevronDown, Users } from "lucide-react";
import type { CompanyRecord } from "../../../shared/company";
import { companyPack, openToolRequests } from "@/lib/company";
import { openTeamMeeting } from "@/lib/company-meeting";
import { listCompanies } from "@/lib/company-client";
import { t } from "@/lib/i18n";
import { useStore } from "@/state/store";
import { CompanyOverview } from "./CompanyOverview";

function CompanyRow({ company, expanded, onToggle, onChanged }: {
  company: CompanyRecord;
  expanded: boolean;
  onToggle: () => void;
  onChanged: (next: CompanyRecord) => void;
}) {
  const { state } = useStore();
  const rowRef = useRef<HTMLLIElement>(null);
  const group = company.groupId ? state.groups.find((candidate) => candidate.id === company.groupId) : undefined;
  const blockers = openToolRequests(company).length;
  useEffect(() => {
    if (expanded) rowRef.current?.scrollIntoView({ block: "start" });
  }, [expanded]);
  return (
    <li ref={rowRef} className="rounded-xl border border-hairline bg-card px-3 py-2.5">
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
            {blockers > 0 ? ` · ${t("company.needsYou")}` : ""}
          </p>
          {company.status === "active" && company.bots.length > 0 && (
            <p className="mt-1 flex items-center gap-1 text-[12px] leading-4 text-ink-tertiary">
              <Users size={12} aria-hidden="true" />
              <span className="truncate">{company.bots.map((entry) => entry.role).join(" · ")}</span>
            </p>
          )}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 ps-9">
        <button type="button" className="ui-button ui-button-sm touch:min-h-10" aria-expanded={expanded} onClick={onToggle}>
          {t(expanded ? "company.hideOverview" : "company.viewOverview")}
          <ChevronDown size={14} aria-hidden="true" className={expanded ? "rotate-180" : undefined} />
        </button>
        {company.status === "active" && group && (
          <button type="button" className="ui-button ui-button-sm touch:min-h-10" onClick={(event) => openTeamMeeting(group.id, event.currentTarget)}>
            {t("company.meetTeam")}
          </button>
        )}
      </div>
      {expanded && (
        <div className="mt-3 border-t border-hairline pt-3">
          <CompanyOverview company={company} onChanged={onChanged} />
        </div>
      )}
    </li>
  );
}

/** Home's companies: one calm row each, expanding into the Company Overview.
 * A just-started company arrives expanded, so setup lands on its overview. */
export function CompanySection({ refreshKey, focusCompanyId }: { refreshKey: number; focusCompanyId?: string | null }) {
  const [companies, setCompanies] = useState<CompanyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setCompanies(await listCompanies());
      setLoadError(false);
    } catch {
      setCompanies([]);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);
  useEffect(() => {
    if (focusCompanyId) setExpandedId(focusCompanyId);
  }, [focusCompanyId, refreshKey]);
  const replace = useCallback((next: CompanyRecord) => {
    setCompanies((current) => current.map((entry) => (entry.id === next.id ? next : entry)));
  }, []);
  if (loading) return null;
  if (companies.length === 0) {
    if (!loadError) return null;
    return (
      <section data-home-section="companies" aria-label={t("company.sectionTitle")}>
        <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("company.sectionTitle")}</h2>
        <div className="mt-2 flex flex-col items-start gap-2 rounded-xl border border-hairline bg-card px-3 py-2.5">
          <p role="alert" className="text-[13px] leading-[18px] text-danger">{t("company.loadError")}</p>
          <button type="button" className="ui-button ui-button-sm ui-button-primary touch:min-h-10" onClick={() => void load()}>
            {t("connectors.action.retry")}
          </button>
        </div>
      </section>
    );
  }
  return (
    <section data-home-section="companies" aria-label={t("company.sectionTitle")}>
      <h2 className="text-[17px] font-semibold leading-6 text-ink">{t("company.sectionTitle")}</h2>
      <ul className="mt-2 flex flex-col gap-2">
        {companies.map((company) => (
          <CompanyRow key={company.id} company={company} expanded={expandedId === company.id}
            onToggle={() => setExpandedId((current) => (current === company.id ? null : company.id))}
            onChanged={replace} />
        ))}
      </ul>
    </section>
  );
}
