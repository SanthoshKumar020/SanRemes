import { useState } from "react";
import type { DepartmentStatus } from "../../../shared/departments.ts";

export type CompanyView = "cockpit" | "inbox" | "standup" | "departments";

export interface CompanyNavDepartment {
  id: string;
  name: string;
  status: DepartmentStatus;
  blocked: number;
}

const STATUS_DOT: Record<DepartmentStatus, string> = { doing: "bg-success", done: "bg-ink-tertiary", blocked: "bg-danger" };

/** The company sidebar: 240px, five top-level items (Home, Inbox, Standup,
 * Chat, and the Departments group), departments as one collapsible group
 * with a status dot each. No rooms, no channels, no org chart, no presence
 * — for one person those are clutter, and the report ranks them as such. */
export function CompanySidebarNav({ companyName, mission, inboxCount, standupAwaiting, departments, view, onSelectView, onSelectDepartment, onOpenChat, hasRoom }: {
  companyName: string;
  mission: string;
  inboxCount: number;
  standupAwaiting: boolean;
  departments: CompanyNavDepartment[];
  view: CompanyView;
  onSelectView: (view: CompanyView) => void;
  onSelectDepartment: (departmentId: string) => void;
  onOpenChat?: () => void;
  hasRoom: boolean;
}) {
  const [departmentsOpen, setDepartmentsOpen] = useState(true);
  const item = (id: CompanyView | "chat", label: string, badge?: string, dot?: boolean) => {
    const active = id !== "chat" && view === id;
    return (
      <button key={id} type="button" aria-current={active ? "page" : undefined}
        disabled={id === "chat" && !hasRoom}
        onClick={() => {
          if (id === "chat") onOpenChat?.();
          else onSelectView(id);
        }}
        className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] leading-[18px] touch:min-h-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50 ${active ? "bg-ink/[0.07] font-medium text-ink" : "text-ink-secondary hover:bg-ink/[0.04]"}`}>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {dot && <span aria-label="Standup awaiting review" className="size-2 shrink-0 rounded-full bg-accent" />}
        {badge && <span className="shrink-0 rounded-full bg-accent/10 px-1.5 py-0.5 text-[11px] font-medium leading-3 text-accent">{badge}</span>}
      </button>
    );
  };
  return (
    <nav aria-label="Company" className="flex w-[240px] shrink-0 flex-col gap-3 border-e border-hairline pe-3">
      <div>
        <p dir="auto" className="truncate text-[13px] font-semibold leading-[18px] text-ink">{companyName}</p>
        <p className="mt-0.5 line-clamp-2 text-[12px] leading-4 text-ink-tertiary">{mission}</p>
      </div>
      <div className="flex flex-col gap-0.5">
        {item("cockpit", "Home")}
        {item("inbox", "Inbox", inboxCount > 0 ? String(inboxCount) : undefined)}
        {item("standup", "Standup", undefined, standupAwaiting)}
        {item("chat", hasRoom ? "Chat" : "Chat — no room yet")}
      </div>
      <div>
        <div className="flex items-center gap-2">
          <button type="button" aria-expanded={departmentsOpen} onClick={() => setDepartmentsOpen((open) => !open)}
            className="min-w-0 flex-1 truncate text-left text-[11px] font-medium uppercase leading-4 tracking-wide text-ink-tertiary hover:text-ink-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
            Departments {departmentsOpen ? "▾" : "▸"}
          </button>
        </div>
        {departmentsOpen && (
          <ul className="mt-1 flex flex-col gap-0.5">
            {departments.length === 0 && (
              <li className="px-2 py-1.5 text-[12px] leading-4 text-ink-tertiary">No departments yet.</li>
            )}
            {departments.map((dept) => (
              <li key={dept.id}>
                <button type="button" onClick={() => onSelectDepartment(dept.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] leading-[18px] text-ink-secondary hover:bg-ink/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus">
                  <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${STATUS_DOT[dept.status]}`} />
                  <span className="min-w-0 flex-1 truncate">{dept.name}</span>
                  {dept.blocked > 0 && <span className="shrink-0 rounded-full bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium leading-3 text-danger">{dept.blocked}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="mt-auto text-[12px] leading-4 text-ink-tertiary">Your whole company. One person. ₹0.</p>
    </nav>
  );
}
