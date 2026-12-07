import { describe, expect, it } from "vitest";
import type { CompanyRecord, CompanyToolRequest } from "../shared/company.ts";
import type { InboxDraft, InboxMessage } from "../shared/comms.ts";
import type { DepartmentRecord } from "../shared/departments.ts";
import { buildCockpit, buildStandupDigest, classifyCompanyInbox, nextStandupAt, standupTimeForField } from "./company-cockpit.ts";

const NOW = new Date(2026, 11, 7, 8, 0, 0).getTime();

const company = (overrides: Partial<CompanyRecord> = {}): CompanyRecord => ({
  id: "co-shop",
  name: "Kumar Stores",
  goal: "Sell groceries to the neighbourhood and never run out of stock.",
  packId: "small-business",
  fieldPackId: "shop",
  status: "active",
  proposal: {
    mission: "Sell groceries to the neighbourhood and never run out of stock.",
    roles: [{ role: "Store Lead", focus: "Runs the shop." }],
    tools: [],
    firstMilestone: "First weekend offer live.",
  },
  bots: [],
  groupId: null,
  connections: [],
  toolRequests: [],
  audit: [],
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

const dept = (overrides: Partial<DepartmentRecord> = {}): DepartmentRecord => ({
  id: "dept-sales",
  companyId: "co-shop",
  field: "shop",
  name: "Sales & Stock",
  goal: "Sell today, never run out of stock.",
  lead: "Store Lead",
  status: "doing",
  currentWork: "Weekend offer: rice 25kg",
  roles: [],
  starterWorkflows: [{ name: "Open to close", steps: ["Open", "Sell", "Count cash", "Reorder", "Close"] }],
  kpis: [{ label: "Today's sales (₹)", hint: "Sales so far today" }],
  handoffs: [],
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

const draft = (overrides: Partial<InboxDraft> = {}): InboxDraft => ({
  id: "draft-1",
  inboxId: "inbox-1",
  to: "supplier@example.com",
  subject: "Weekend offer order",
  text: "Please send 25kg rice.",
  status: "draft",
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

const message = (overrides: Partial<InboxMessage> = {}): InboxMessage => ({
  id: "msg-1",
  inboxId: "inbox-1",
  from: "customer@example.com",
  to: "shop@example.com",
  subject: "Do you stock atta?",
  text: "Do you stock atta?",
  at: NOW,
  source: "manual-test",
  routed: false,
  ...overrides,
});

const toolRequest = (overrides: Partial<CompanyToolRequest> = {}): CompanyToolRequest => ({
  id: "req-1",
  at: NOW,
  app: "googlesheets",
  appLabel: "Google Sheets",
  botId: "bot-1",
  purpose: "Record today's bills",
  status: "open",
  ...overrides,
});

describe("buildCockpit", () => {
  it("counts departments, approvals, blocks and tool requests from the stores", () => {
    const sales = dept({
      handoffs: [
        { id: "h1", at: NOW, task: "Check stock", fromDepartmentId: "dept-mkt", fromDepartmentName: "Marketing", toDepartmentId: "dept-sales", toDepartmentName: "Sales & Stock", files: [], deliveredFiles: [], status: "received" },
        { id: "h2", at: NOW, task: "Count cash", fromDepartmentId: "dept-sales", fromDepartmentName: "Sales & Stock", toDepartmentId: "dept-fin", toDepartmentName: "Finance", files: [], deliveredFiles: [], status: "done" },
      ],
    });
    const finance = dept({ id: "dept-fin", name: "Finance", lead: "Finance Lead", status: "blocked", currentWork: undefined, handoffs: [] });
    const cockpit = buildCockpit({
      company: company({ toolRequests: [toolRequest()] }),
      departments: [sales, finance],
      drafts: [draft()],
      messages: [message()],
      toolRequests: [toolRequest()],
      meetings: [],
      now: NOW,
    });
    expect(cockpit.departments).toHaveLength(2);
    expect(cockpit.departments[0]).toMatchObject({ doing: 1, done: 1, blocked: 0, goalProgress: 0.5 });
    expect(cockpit.departments[1]).toMatchObject({ doing: 0, done: 0, blocked: 1, goalProgress: null });
    expect(cockpit.needsYou).toEqual({ approvals: 1, blocked: 1, openToolRequests: 1, unroutedMessages: 1 });
    expect(cockpit.risks).toHaveLength(3);
    expect(cockpit.fieldLabel).toBe("Shop / retail");
    expect(cockpit.customerPlural).toBe("customers");
    expect(cockpit.firstGoal).toBe("First weekend offer live.");
  });

  it("never invents a money figure: every KPI value is null until real data exists", () => {
    const cockpit = buildCockpit({
      company: company(),
      departments: [dept()],
      drafts: [],
      messages: [],
      toolRequests: [],
      meetings: [],
      now: NOW,
    });
    expect(cockpit.kpis.length).toBeGreaterThan(0);
    expect(cockpit.kpis.every((kpi) => kpi.value === null)).toBe(true);
    expect(JSON.stringify(cockpit)).not.toMatch(/₹\s?\d/);
    expect(JSON.stringify(cockpit)).not.toMatch(/revenue/i);
  });

  it("passes deployment status through from the company record", () => {
    const cockpit = buildCockpit({
      company: company({
        deployments: [{ id: "d1", url: "https://shop-preview.vercel.app", status: "READY", projectName: "shop-site", source: "workspace", createdAt: NOW, updatedAt: NOW }],
      }),
      departments: [dept()],
      drafts: [],
      messages: [],
      toolRequests: [],
      meetings: [],
      now: NOW,
    });
    expect(cockpit.deployments).toEqual([
      { projectName: "shop-site", url: "https://shop-preview.vercel.app", status: "READY", updatedAt: NOW },
    ]);
  });
});

describe("nextStandupAt", () => {
  it("is 09:00 the same day before 09:00, and the next day after", () => {
    const morning = new Date(2026, 11, 7, 8, 0, 0).getTime();
    const next = nextStandupAt(morning, "shop");
    expect(next).not.toBeNull();
    const date = new Date(next!);
    expect([date.getHours(), date.getMinutes()]).toEqual([9, 0]);
    expect(date.getDate()).toBe(7);
    const late = new Date(2026, 11, 7, 10, 0, 0).getTime();
    const nextLate = new Date(nextStandupAt(late, "shop")!);
    expect([nextLate.getHours(), nextLate.getDate()]).toEqual([9, 8]);
  });

  it("runs at 11:00 for a restaurant, before service", () => {
    expect(standupTimeForField("restaurant")).toBe("11:00");
    const morning = new Date(2026, 11, 7, 8, 0, 0).getTime();
    expect(new Date(nextStandupAt(morning, "restaurant")!).getHours()).toBe(11);
  });
});

describe("buildStandupDigest", () => {
  it("generates Yesterday / Today / Blocked from department state for a shop", () => {
    const sales = dept({
      handoffs: [
        { id: "h1", at: NOW - 3_600_000, task: "Count cash", fromDepartmentId: "dept-sales", fromDepartmentName: "Sales & Stock", toDepartmentId: "dept-fin", toDepartmentName: "Finance", files: [], deliveredFiles: [], status: "done" },
        { id: "h2", at: NOW, task: "Check stock for the weekend offer", fromDepartmentId: "dept-mkt", fromDepartmentName: "Marketing", toDepartmentId: "dept-sales", toDepartmentName: "Sales & Stock", files: [], deliveredFiles: [], status: "received" },
      ],
    });
    const digest = buildStandupDigest({
      company: company(),
      departments: [sales],
      drafts: [],
      messages: [],
      previousDigests: [],
      now: NOW,
    });
    expect(digest.date).toBe("2026-12-07");
    expect(digest.sections).toHaveLength(1);
    expect(digest.sections[0]!.yesterday).toEqual(["Done: Count cash"]);
    expect(digest.sections[0]!.today).toEqual(["Weekend offer: rice 25kg", "Marketing: Check stock for the weekend offer"]);
    expect(digest.sections[0]!.blocked).toEqual(["No blockers."]);
    expect(digest.recurringBlockers).toEqual([]);
  });

  it("says plainly when a department has nothing to report", () => {
    const digest = buildStandupDigest({
      company: company(),
      departments: [dept({ currentWork: undefined })],
      drafts: [],
      messages: [],
      previousDigests: [],
      now: NOW,
    });
    expect(digest.sections[0]!.yesterday).toEqual(["Nothing marked done yesterday."]);
    expect(digest.sections[0]!.today).toEqual(["Nothing on the board yet."]);
  });

  it("flags a blocker that has run three days in a row", () => {
    const blocked = dept({ status: "blocked" });
    const previous = [0, 1].map((day) => buildStandupDigest({
      company: company(),
      departments: [blocked],
      drafts: [],
      messages: [],
      previousDigests: [],
      now: NOW - day * 86_400_000,
    }));
    const digest = buildStandupDigest({
      company: company(),
      departments: [blocked],
      drafts: [],
      messages: [],
      previousDigests: previous,
      now: NOW,
    });
    expect(digest.recurringBlockers).toEqual(["Sales & Stock is blocked."]);
  });
});

describe("classifyCompanyInbox", () => {
  const base = {
    companyId: "co-shop",
    departments: [dept()],
    drafts: [draft()],
    messages: [message()],
    toolRequests: [toolRequest()],
    snoozed: {},
    now: NOW,
  };

  it("puts approvals, tool requests and unrouted messages in Priority", () => {
    const view = classifyCompanyInbox(base);
    expect(view.counts).toEqual({ priority: 3, other: 0, snoozed: 0, done: 0 });
    expect(view.priority.map((item) => item.kind)).toEqual(["approval", "tool-request", "message"]);
    expect(view.priority.find((item) => item.kind === "approval")!.canApprove).toBe(true);
  });

  it("puts routed messages and decided drafts in Other", () => {
    const view = classifyCompanyInbox({
      ...base,
      drafts: [draft({ status: "approved" })],
      messages: [message({ routed: true, departmentName: "Sales & Stock" })],
      toolRequests: [],
    });
    expect(view.counts).toEqual({ priority: 0, other: 2, snoozed: 0, done: 0 });
  });

  it("snoozing hides an item and an expired snooze returns it", () => {
    const hidden = classifyCompanyInbox({
      ...base,
      snoozed: { "message:inbox-1:msg-1": { state: "snoozed", until: NOW + 3_600_000 } },
    });
    expect(hidden.counts.priority).toBe(2);
    expect(hidden.counts.snoozed).toBe(1);
    const returned = classifyCompanyInbox({
      ...base,
      snoozed: { "message:inbox-1:msg-1": { state: "snoozed", until: NOW - 1 } },
    });
    expect(returned.counts.priority).toBe(3);
    expect(returned.counts.snoozed).toBe(0);
  });

  it("marking done hides an item for good", () => {
    const view = classifyCompanyInbox({
      ...base,
      snoozed: { "tool-request:req-1": { state: "done", until: null } },
    });
    expect(view.counts).toEqual({ priority: 2, other: 0, snoozed: 0, done: 1 });
  });
});
