// The company operating surface: the Executive Cockpit (Home), the async
// standup digest, and the unified company inbox. Every number here is a live
// count from a store or a pack label with no value yet — a KPI label with no
// real figure behind it carries a null value, never an invented one.
import type { DepartmentStatus } from "./departments.ts";

/** One department row on the cockpit: its live counts, its goal, and the
 * progress of the work it has actually finished. `goalProgress` is the share
 * of its handoffs marked done, or null when it has handed nothing off yet. */
export interface CockpitDepartmentRow {
  id: string;
  name: string;
  lead: string;
  goal: string;
  status: DepartmentStatus;
  currentWork?: string;
  /** Handoffs still open (sent or received, not done). */
  doing: number;
  /** Handoffs marked done. */
  done: number;
  /** 1 when the department is blocked, else 0. */
  blocked: number;
  goalProgress: number | null;
  latest: string | null;
  kpiLabels: string[];
}

export interface CockpitNeedsYou {
  /** Outbound drafts waiting for the founder's approval. */
  approvals: number;
  /** Departments whose status is blocked. */
  blocked: number;
  /** Bots stopped on a tool they do not have. */
  openToolRequests: number;
  /** Shared-inbox messages not yet routed to a department. */
  unroutedMessages: number;
}

export interface CockpitDeployment {
  projectName: string;
  url: string;
  status: string;
  updatedAt: number;
}

/** The cockpit reads from departments, the inbox, deployments, and meetings;
 * nothing is entered on it. `kpis` are the field pack's labels with a null
 * value until a real figure exists; `risks` are live watchlist lines, and
 * `watches` are the pack's watchlist labels with nothing live behind them. */
export interface CompanyCockpit {
  companyId: string;
  companyName: string;
  mission: string;
  fieldLabel: string | null;
  customerPlural: string | null;
  needsYou: CockpitNeedsYou;
  departments: CockpitDepartmentRow[];
  kpis: Array<{ label: string; hint: string; value: string | null }>;
  deployments: CockpitDeployment[];
  risks: string[];
  watches: string[];
  meetingsRecorded: number;
  firstGoal: string | null;
  firstGoalDueAt: number | null;
  nextStandupAt: number | null;
}

/** One department's section of a standup digest. Yesterday names finished
 * work, Today names the work on the board, Blocked names what is stuck, and
 * NeedsYou names what waits on the founder. A department with nothing to
 * report says so in one line. */
export interface StandupSection {
  departmentId: string;
  departmentName: string;
  lead: string;
  yesterday: string[];
  today: string[];
  blocked: string[];
  needsYou: string[];
}

export interface StandupDigest {
  companyId: string;
  date: string;
  generatedAt: number;
  sections: StandupSection[];
  /** A blocker line that has run three days in a row. */
  recurringBlockers: string[];
}

export type StandupStatus = "scheduled" | "ready" | "approved";

export interface StandupRecord {
  id: string;
  companyId: string;
  date: string;
  scheduledFor: number;
  status: StandupStatus;
  digest?: StandupDigest;
  reviewedAt?: number;
}

export type CompanyInboxKind = "approval" | "tool-request" | "blocked" | "message";

export interface CompanyInboxItem {
  id: string;
  kind: CompanyInboxKind;
  title: string;
  detail: string;
  departmentName?: string;
  at: number;
  unread: boolean;
  canApprove: boolean;
  canSnooze: boolean;
}

export interface CompanyInboxView {
  companyId: string;
  priority: CompanyInboxItem[];
  other: CompanyInboxItem[];
  counts: { priority: number; other: number; snoozed: number; done: number };
}
