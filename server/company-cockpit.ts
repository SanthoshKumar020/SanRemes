// Pure builders for the company operating surface: the cockpit reads live
// counts out of the stores, the standup digest reads department state, and
// the inbox classifier sorts company items into Priority and Other. Nothing
// here invents a figure: a KPI with no real data behind it stays null.
import type { CompanyRecord } from "../shared/company.ts";
import type {
  CompanyInboxItem,
  CompanyInboxView,
  CompanyCockpit,
  StandupDigest,
  StandupSection,
} from "../shared/company-cockpit.ts";
import type { DepartmentRecord } from "../shared/departments.ts";
import type { FieldPack } from "../shared/departments.ts";
import type { CompanyMeeting, InboxDraft, InboxMessage } from "../shared/comms.ts";
import type { CompanyToolRequest } from "../shared/company.ts";
import { fieldPack } from "./field-packs/index.ts";
import { ALL_DAYS, nextOccurrence } from "./routine-schedules.ts";

const DAY_MS = 86_400_000;

const dateKey = (at: number): string => {
  const date = new Date(at);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/** The standup runs before service for a restaurant, at 9:00 otherwise. */
export const standupTimeForField = (field: string | undefined): string =>
  field === "restaurant" ? "11:00" : "09:00";

/** The next standup time after `after`, from the same daily schedule the
 * routines engine uses, so the digest and the routine calendar agree. */
export function nextStandupAt(after: number, field?: string): number | null {
  return nextOccurrence(
    { type: "daily", time: standupTimeForField(field), weekdays: ALL_DAYS },
    after,
  );
}

const openHandoffs = (dept: DepartmentRecord): number =>
  dept.handoffs.filter((entry) => entry.status !== "done").length;

const doneHandoffs = (dept: DepartmentRecord): number =>
  dept.handoffs.filter((entry) => entry.status === "done").length;

export function buildCockpit(input: {
  company: CompanyRecord;
  departments: DepartmentRecord[];
  drafts: InboxDraft[];
  messages: InboxMessage[];
  toolRequests: CompanyToolRequest[];
  meetings: CompanyMeeting[];
  now: number;
}): CompanyCockpit {
  const { company, departments, drafts, messages, toolRequests, meetings, now } = input;
  const pack: FieldPack | null = company.fieldPackId ? fieldPack(company.fieldPackId) : null;
  const awaitingApproval = drafts.filter((entry) => entry.status === "draft");
  const blocked = departments.filter((entry) => entry.status === "blocked");
  const openRequests = toolRequests.filter((entry) => entry.status === "open");
  const unrouted = messages.filter((entry) => !entry.routed);
  const risks: string[] = [
    ...blocked.map((entry) => `${entry.name} is blocked.`),
    ...openRequests.map((entry) => `${entry.appLabel} is needed: ${entry.purpose}`),
    ...(awaitingApproval.length > 0 ? [`${awaitingApproval.length} draft${awaitingApproval.length === 1 ? "" : "s"} waiting for approval.`] : []),
  ];
  return {
    companyId: company.id,
    companyName: company.name,
    mission: company.proposal.mission,
    fieldLabel: pack?.label ?? null,
    customerPlural: pack?.vocabulary.customerPlural ?? null,
    needsYou: {
      approvals: awaitingApproval.length,
      blocked: blocked.length,
      openToolRequests: openRequests.length,
      unroutedMessages: unrouted.length,
    },
    departments: departments.map((dept) => {
      const doing = openHandoffs(dept);
      const done = doneHandoffs(dept);
      const total = doing + done;
      const latestHandoff = [...dept.handoffs].sort((a, b) => b.at - a.at)[0];
      return {
        id: dept.id,
        name: dept.name,
        lead: dept.lead,
        goal: dept.goal,
        status: dept.status,
        ...(dept.currentWork ? { currentWork: dept.currentWork } : {}),
        doing,
        done,
        blocked: dept.status === "blocked" ? 1 : 0,
        goalProgress: total === 0 ? null : done / total,
        latest: latestHandoff ? `${latestHandoff.fromDepartmentName} → ${latestHandoff.toDepartmentName}: ${latestHandoff.task}` : dept.currentWork ?? null,
        kpiLabels: dept.kpis.map((kpi) => kpi.label),
      };
    }),
    kpis: (pack?.kpis ?? []).map((kpi) => ({ label: kpi.label, hint: kpi.hint, value: null })),
    deployments: (company.deployments ?? []).slice(0, 3).map((entry) => ({
      projectName: entry.projectName,
      url: entry.url,
      status: entry.status,
      updatedAt: entry.updatedAt,
    })),
    risks,
    watches: pack?.watchlist ?? [],
    meetingsRecorded: meetings.length,
    firstGoal: company.proposal.firstMilestone || null,
    firstGoalDueAt: company.proposal.firstGoalDueAt ?? null,
    nextStandupAt: nextStandupAt(now, company.fieldPackId),
  };
}

const doneSince = (dept: DepartmentRecord, since: number): string[] =>
  dept.handoffs
    .filter((entry) => entry.status === "done" && entry.at >= since)
    .map((entry) => `Done: ${entry.task}`);

const openWork = (dept: DepartmentRecord): string[] => {
  const lines: string[] = [];
  if (dept.currentWork) lines.push(dept.currentWork);
  for (const entry of dept.handoffs.filter((item) => item.status === "received")) {
    lines.push(`${entry.fromDepartmentName}: ${entry.task}`);
  }
  return lines;
};

/** The async standup: one written section per active department, generated
 * from the department's own handoffs and current work. Patient names never
 * appear here — handoff tasks are operational lines, and a department with
 * nothing to report says so. */
export function buildStandupDigest(input: {
  company: CompanyRecord;
  departments: DepartmentRecord[];
  drafts: InboxDraft[];
  messages: InboxMessage[];
  previousDigests: StandupDigest[];
  now: number;
}): StandupDigest {
  const { company, departments, drafts, messages, previousDigests, now } = input;
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  const yesterdayStart = dayStart.getTime() - DAY_MS;
  const sections: StandupSection[] = departments.map((dept) => {
    const yesterday = doneSince(dept, yesterdayStart);
    const today = openWork(dept);
    const blocked = dept.status === "blocked" ? [`${dept.name} is blocked.`] : [];
    const needsYou = [
      ...drafts
        .filter((entry) => entry.status === "draft" && entry.departmentId === dept.id)
        .map((entry) => `Draft waiting for approval: ${entry.subject}`),
      ...messages
        .filter((entry) => !entry.routed && entry.departmentId === dept.id)
        .map((entry) => `Unrouted message: ${entry.subject}`),
    ];
    return {
      departmentId: dept.id,
      departmentName: dept.name,
      lead: dept.lead,
      yesterday: yesterday.length > 0 ? yesterday : ["Nothing marked done yesterday."],
      today: today.length > 0 ? today : ["Nothing on the board yet."],
      blocked: blocked.length > 0 ? blocked : ["No blockers."],
      needsYou,
    };
  });
  const blockedLines = sections.flatMap((section) => section.blocked.filter((line) => line !== "No blockers."));
  const recurringBlockers = blockedLines.filter((line) =>
    previousDigests.slice(-2).every((digest) =>
      digest.sections.some((section) => section.blocked.includes(line)),
    ),
  );
  return {
    companyId: company.id,
    date: dateKey(now),
    generatedAt: now,
    sections,
    recurringBlockers: [...new Set(recurringBlockers)],
  };
}

export type SnoozedState = Record<string, { state: "snoozed" | "done"; until: number | null }>;

/** The unified company inbox: approvals, open tool requests, blocked
 * departments and unrouted messages are Priority; routed messages and
 * decided drafts are Other. Snoozed and done items are counted, not listed. */
export function classifyCompanyInbox(input: {
  companyId: string;
  departments: DepartmentRecord[];
  drafts: InboxDraft[];
  messages: InboxMessage[];
  toolRequests: CompanyToolRequest[];
  snoozed: SnoozedState;
  now: number;
}): CompanyInboxView {
  const { companyId, departments, drafts, messages, toolRequests, snoozed, now } = input;
  const hidden = (id: string): boolean => {
    const entry = snoozed[id];
    if (!entry) return false;
    if (entry.state === "done") return true;
    return entry.until !== null && entry.until > now;
  };
  const priority: CompanyInboxItem[] = [];
  const other: CompanyInboxItem[] = [];
  for (const draft of drafts.filter((entry) => entry.status === "draft")) {
    const id = `draft:${draft.inboxId}:${draft.id}`;
    if (hidden(id)) continue;
    priority.push({
      id,
      kind: "approval",
      title: `Approve: ${draft.subject}`,
      detail: `${draft.authorRole ?? "A department"} drafted this for ${draft.to}. Nothing goes out until you approve it.`,
      ...(draft.departmentName ? { departmentName: draft.departmentName } : {}),
      at: draft.updatedAt,
      unread: true,
      canApprove: true,
      canSnooze: true,
    });
  }
  for (const request of toolRequests.filter((entry) => entry.status === "open")) {
    const id = `tool-request:${request.id}`;
    if (hidden(id)) continue;
    priority.push({
      id,
      kind: "tool-request",
      title: `${request.appLabel} needed`,
      detail: request.purpose,
      at: request.at,
      unread: true,
      canApprove: false,
      canSnooze: true,
    });
  }
  for (const dept of departments.filter((entry) => entry.status === "blocked")) {
    const id = `blocked:${dept.id}`;
    if (hidden(id)) continue;
    priority.push({
      id,
      kind: "blocked",
      title: `${dept.name} is blocked`,
      detail: dept.currentWork ? `Working on: ${dept.currentWork}` : dept.goal,
      departmentName: dept.name,
      at: dept.updatedAt,
      unread: true,
      canApprove: false,
      canSnooze: true,
    });
  }
  for (const message of messages) {
    const id = `message:${message.inboxId}:${message.id}`;
    if (hidden(id)) continue;
    const item: CompanyInboxItem = {
      id,
      kind: "message",
      title: message.subject,
      detail: `${message.from} → ${message.to}${message.routed ? ` · routed to ${message.departmentName ?? "a department"}` : " · not routed yet"}`,
      ...(message.departmentName ? { departmentName: message.departmentName } : {}),
      at: message.at,
      unread: !message.routed,
      canApprove: false,
      canSnooze: true,
    };
    if (message.routed) other.push(item);
    else priority.push(item);
  }
  for (const draft of drafts.filter((entry) => entry.status !== "draft")) {
    const id = `draft:${draft.inboxId}:${draft.id}`;
    if (hidden(id)) continue;
    other.push({
      id,
      kind: "approval",
      title: `${draft.subject} — ${draft.status}`,
      detail: `To ${draft.to}.`,
      ...(draft.departmentName ? { departmentName: draft.departmentName } : {}),
      at: draft.updatedAt,
      unread: false,
      canApprove: false,
      canSnooze: true,
    });
  }
  const byAt = (a: CompanyInboxItem, b: CompanyInboxItem): number => b.at - a.at;
  priority.sort(byAt);
  other.sort(byAt);
  const snoozedCount = Object.values(snoozed).filter(
    (entry) => entry.state === "snoozed" && entry.until !== null && entry.until > now,
  ).length;
  const doneCount = Object.values(snoozed).filter((entry) => entry.state === "done").length;
  return {
    companyId,
    priority,
    other,
    counts: { priority: priority.length, other: other.length, snoozed: snoozedCount, done: doneCount },
  };
}
