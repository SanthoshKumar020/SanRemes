import { mkdtempSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { RequestAuth } from "../request-auth.ts";
import { CommsStore } from "../comms-store.ts";
import { CompanyStore } from "../company-store.ts";
import { DepartmentStore } from "../departments.ts";
import { createCompanyRoutes } from "./company.ts";
import type { RouteContext } from "./table.ts";

const proposal = {
  mission: "Every patient booked, seen, billed, and followed up.",
  roles: [{ role: "Care Lead", focus: "Runs the front desk." }],
  tools: [{ slug: "gmail", label: "Gmail", required: true }],
  firstMilestone: "First week of appointments reconciled.",
};

function fixture() {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-company-ui-"));
  const store = new CompanyStore({ dataDir, now: () => 1000 });
  const handler = createCompanyRoutes({ store, groups: () => [{ id: "g1", threadId: "t1" }] });
  const call = async (path: string, method: string, body?: unknown) => {
    const sent: Array<{ status: number; body: any }> = [];
    const out = await handler({
      req: { headers: {} } as unknown as IncomingMessage,
      res: {} as ServerResponse,
      url: new URL(`http://localhost${path}`),
      path,
      method,
      auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth,
      json: ((_res: ServerResponse, status: number, response: unknown) => { sent.push({ status, body: response }); }) as RouteContext["json"],
      readBody: (async () => body) as RouteContext["readBody"],
    });
    return { out, sent };
  };
  return { dataDir, store, call };
}

async function foundedClinic(fx: ReturnType<typeof fixture>) {
  const created = await fx.call("/api/companies", "POST", { goal: "run a clinic", packId: "small-business", fieldPackId: "clinic", proposal });
  expect(created.sent[0]?.status).toBe(201);
  return created.sent[0]?.body.company.id as string;
}

describe("company-ui routes", () => {
  it("founds a clinic company with the right departments, KPIs and vocabulary", async () => {
    const fx = fixture();
    const id = await foundedClinic(fx);
    const cockpit = await fx.call(`/api/companies/${id}/cockpit`, "GET");
    expect(cockpit.sent[0]?.status).toBe(200);
    const view = cockpit.sent[0]?.body.cockpit;
    expect(view.departments).toHaveLength(6);
    expect(view.departments.map((dept: { name: string }) => dept.name)).toContain("Front Desk & Care");
    expect(view.fieldLabel).toBe("Clinic / health practice");
    expect(view.customerPlural).toBe("patients");
    expect(view.kpis.map((kpi: { label: string }) => kpi.label)).toContain("Appointments today");
    expect(view.kpis.every((kpi: { value: unknown }) => kpi.value === null)).toBe(true);
    expect(view.needsYou).toEqual({ approvals: 0, blocked: 0, openToolRequests: 0, unroutedMessages: 0 });
    expect(view.departments.every((dept: { goalProgress: unknown }) => dept.goalProgress === null)).toBe(true);
    expect(view.risks).toEqual([]);
    expect(view.nextStandupAt).toBeGreaterThan(Date.now());
  });

  it("cockpit counts match the department store after a handoff is done", async () => {
    const fx = fixture();
    const id = await foundedClinic(fx);
    const departments = new DepartmentStore({ dataDir: fx.dataDir });
    const [front, lab] = departments.list(id);
    const moved = await departments.handoff(id, front!.id, { toDepartmentId: lab!.id, task: "Send the blood report for review" });
    expect("error" in moved).toBe(false);
    if ("error" in moved) return;
    const done = departments.completeHandoff(id, lab!.id, moved.handoff.id);
    expect("error" in done).toBe(false);
    const cockpit = await fx.call(`/api/companies/${id}/cockpit`, "GET");
    const view = cockpit.sent[0]?.body.cockpit;
    const frontRow = view.departments.find((dept: { id: string }) => dept.id === front!.id);
    const labRow = view.departments.find((dept: { id: string }) => dept.id === lab!.id);
    expect(frontRow).toMatchObject({ doing: 0, done: 1, goalProgress: 1 });
    expect(labRow).toMatchObject({ doing: 0, done: 1, goalProgress: 1 });
  });

  it("schedules the first standup, generates today's digest, and approves it", async () => {
    const fx = fixture();
    const id = await foundedClinic(fx);
    const scheduled = await fx.call(`/api/companies/${id}/standups`, "POST", {});
    expect(scheduled.sent[0]?.status).toBe(201);
    const record = scheduled.sent[0]?.body.standup;
    expect(record.status).toBe("scheduled");
    expect(new Date(record.scheduledFor).getHours()).toBe(9);
    const listed = await fx.call(`/api/companies/${id}/standups`, "GET");
    expect(listed.sent[0]?.status).toBe(200);
    expect(listed.sent[0]?.body.today.sections).toHaveLength(6);
    expect(listed.sent[0]?.body.today.sections[0].departmentName).toBe("Front Desk & Care");
    expect(listed.sent[0]?.body.today.sections[0].today).toContain("Book to follow-up: Book");
    expect(listed.sent[0]?.body.nextStandupAt).toBeGreaterThan(Date.now());
    const approved = await fx.call(`/api/companies/${id}/standups/${record.id}/approve`, "POST", {});
    expect(approved.sent[0]?.status).toBe(200);
    expect(approved.sent[0]?.body.standup.status).toBe("approved");
    expect(approved.sent[0]?.body.standup.digest.sections).toHaveLength(6);
  });

  it("triage: approve and snooze change the company inbox state", async () => {
    const fx = fixture();
    const id = await foundedClinic(fx);
    const comms = new CommsStore({ dataDir: fx.dataDir });
    const inbox = comms.createInbox(id, { name: "Care inbox", addresses: ["care@clinic.example"] });
    expect("error" in inbox).toBe(false);
    if ("error" in inbox) return;
    const departments = new DepartmentStore({ dataDir: fx.dataDir });
    const front = departments.list(id)[0]!;
    const draft = comms.createDraft(inbox.id, {
      to: "patient@example.com", subject: "Follow-up reminder", text: "Your follow-up is due.",
      departmentId: front.id, departmentName: front.name, authorRole: "Care Lead",
    });
    expect("error" in draft).toBe(false);
    if ("error" in draft) return;
    const msg = comms.recordMessage(inbox.id, { from: "walkin@example.com", to: "care@clinic.example", subject: "Do you take walk-ins?", text: "Do you take walk-ins?", source: "manual-test" }, null);
    expect("error" in msg).toBe(false);
    const before = await fx.call(`/api/companies/${id}/company-inbox`, "GET");
    expect(before.sent[0]?.body.inbox.counts).toEqual({ priority: 2, other: 0, snoozed: 0, done: 0 });
    const approve = await fx.call(`/api/companies/${id}/company-inbox/${encodeURIComponent(`draft:${inbox.id}:${draft.id}`)}/approve`, "POST", {});
    expect(approve.sent[0]?.status).toBe(200);
    expect(approve.sent[0]?.body.draft.status).toBe("approved");
    const afterApprove = await fx.call(`/api/companies/${id}/company-inbox`, "GET");
    expect(afterApprove.sent[0]?.body.inbox.counts).toEqual({ priority: 1, other: 1, snoozed: 0, done: 0 });
    const snooze = await fx.call(`/api/companies/${id}/company-inbox/${encodeURIComponent(`message:${inbox.id}:${(msg as { id: string }).id}`)}/snooze`, "POST", { until: Date.now() + 3_600_000 });
    expect(snooze.sent[0]?.status).toBe(200);
    const afterSnooze = await fx.call(`/api/companies/${id}/company-inbox`, "GET");
    expect(afterSnooze.sent[0]?.body.inbox.counts).toEqual({ priority: 0, other: 1, snoozed: 1, done: 0 });
    const done = await fx.call(`/api/companies/${id}/company-inbox/${encodeURIComponent(`message:${inbox.id}:${(msg as { id: string }).id}`)}/done`, "POST", {});
    expect(done.sent[0]?.status).toBe(200);
    const afterDone = await fx.call(`/api/companies/${id}/company-inbox`, "GET");
    expect(afterDone.sent[0]?.body.inbox.counts).toEqual({ priority: 0, other: 1, snoozed: 0, done: 1 });
  });

  it("returns 404 for an unknown company on every company-ui route", async () => {
    const fx = fixture();
    for (const path of ["/api/companies/nope/cockpit", "/api/companies/nope/standups", "/api/companies/nope/company-inbox"]) {
      const result = await fx.call(path, "GET");
      expect(result.sent[0]?.status).toBe(404);
    }
  });
});
