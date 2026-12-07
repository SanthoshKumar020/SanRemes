import { useCallback, useEffect, useState } from "react";
import type { CompanyRecord } from "../../../shared/company";
import type { CompanyCockpit as CompanyCockpitData } from "../../../shared/company-cockpit";
import { getCompanyCockpit, getCompanyInbox, listStandups } from "@/lib/company-ui-client";
import { CompanyCockpit } from "./CompanyCockpit";
import { CompanyInbox } from "./CompanyInbox";
import { CompanyStandup } from "./CompanyStandup";
import { CompanySidebarNav, type CompanyView } from "./CompanySidebarNav";
import { DepartmentsView } from "./DepartmentsView";

/** One company's home: its own 240px sidebar (Home, Inbox, Standup, Chat,
 * Departments) beside the cockpit, inbox, standup, or department board. The
 * app-level sidebar is untouched; this is the company's own navigation. */
export function CompanyHome({ company, focusDepartmentId, onOpenChat }: {
  company: CompanyRecord;
  focusDepartmentId?: string | null;
  onOpenChat?: () => void;
}) {
  const [view, setView] = useState<CompanyView>(focusDepartmentId ? "departments" : "cockpit");
  const [focus, setFocus] = useState<string | null>(focusDepartmentId ?? null);
  const [cockpit, setCockpit] = useState<CompanyCockpitData | null>(null);
  const [inboxCount, setInboxCount] = useState(0);
  const [standupAwaiting, setStandupAwaiting] = useState(false);
  useEffect(() => { setView(focusDepartmentId ? "departments" : "cockpit"); setFocus(focusDepartmentId ?? null); }, [focusDepartmentId]);

  const loadNav = useCallback(async () => {
    try {
      const next = await getCompanyCockpit(company.id);
      setCockpit(next);
    } catch {
      setCockpit(null);
    }
    try {
      const inbox = await getCompanyInbox(company.id);
      setInboxCount(inbox.counts.priority);
    } catch {
      setInboxCount(0);
    }
  }, [company.id]);
  useEffect(() => { void loadNav(); }, [loadNav, view]);
  useEffect(() => {
    let cancelled = false;
    listStandups(company.id).then((result) => {
      if (cancelled) return;
      setStandupAwaiting(result.standups.some((entry) => entry.status === "scheduled" || entry.status === "ready"));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [company.id, view]);

  const selectDepartment = (departmentId: string) => {
    setFocus(departmentId);
    setView("departments");
  };
  return (
    <div className="flex gap-3">
      <CompanySidebarNav
        companyName={company.name}
        mission={company.proposal.mission}
        inboxCount={inboxCount}
        standupAwaiting={standupAwaiting}
        departments={(cockpit?.departments ?? []).map((dept) => ({ id: dept.id, name: dept.name, status: dept.status, blocked: dept.blocked }))}
        view={view}
        onSelectView={setView}
        onSelectDepartment={selectDepartment}
        onOpenChat={onOpenChat}
        hasRoom={Boolean(company.groupId)}
      />
      <div className="min-w-0 flex-1">
        {view === "cockpit" && (
          <CompanyCockpit companyId={company.id} onOpenInbox={() => setView("inbox")} onSelectDepartment={selectDepartment} />
        )}
        {view === "inbox" && <CompanyInbox companyId={company.id} />}
        {view === "standup" && <CompanyStandup companyId={company.id} />}
        {view === "departments" && <DepartmentsView companyId={company.id} focusDepartmentId={focus} />}
      </div>
    </div>
  );
}
