import { mkdtempSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { RequestAuth } from "../request-auth.ts";
import { CompanyStore } from "../company-store.ts";
import { CommsStore } from "../comms-store.ts";
import { DepartmentStore } from "../departments.ts";
import { createCommsRoutes } from "./comms.ts";
import { PASS, type RouteContext } from "./table.ts";

const proposal = {
  mission: "Run a shop that sells online.",
  roles: [{ role: "Support", focus: "Answers customers." }],
  tools: [{ slug: "gmail", label: "Gmail", required: true }],
  firstMilestone: "First order answered in the room.",
};

type Sent = Array<{ status: number; body: unknown }>;

const bodyAt = <T>(sent: Sent): T => sent[0]!.body as T;
const statusAt = (sent: Sent): number => sent[0]!.status;

function fixture(sendMail?: (from: string, to: string, subject: string, text: string) => Promise<{ ok: true; messageId: string } | { ok: false; error: string }>) {
  const dir = mkdtempSync(join(tmpdir(), "sanremes-comms-routes-"));
  const companies = new CompanyStore({ dataDir: dir, now: () => 1000 });
  const departments = new DepartmentStore({ dataDir: dir, now: () => 1000 });
  const store = new CommsStore({ dataDir: dir, now: () => 1000 });
  const sentMail: Array<{ from: string; to: string; subject: string; text: string }> = [];
  const mailer = sendMail ?? (async (from: string, to: string, subject: string, text: string) => {
    sentMail.push({ from, to, subject, text });
    return { ok: true as const, messageId: "smtp-1" };
  });
  const handler = createCommsRoutes({ companies, departments, store, dataDir: dir, sendMail: mailer });
  const call = async (path: string, method: string, body?: unknown) => {
    const sent: Sent = [];
    const out = await handler({
      req: { headers: { "content-type": "application/json" } } as unknown as IncomingMessage,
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
  const makeCompany = () => {
    const created = companies.create({ goal: "run a shop", packId: "software", proposal });
    if ("error" in created) throw new Error(created.error);
    return created.id;
  };
  const makeDepartment = (companyId: string, name: string) => {
    const created = departments.create(companyId, { name, goal: `${name} for the shop`, field: "shop", lead: "Asha" });
    if ("error" in created) throw new Error(created.error);
    return created;
  };
  return { dir, companies, departments, store, call, makeCompany, makeDepartment, sentMail };
}

async function makeInbox(fx: ReturnType<typeof fixture>, companyId: string, departmentId: string) {
  const inbox = await fx.call(`/api/companies/${companyId}/comms/inboxes`, "POST", { name: "Support", addresses: ["support@example.com"] });
  expect(statusAt(inbox.sent)).toBe(201);
  const inboxId = bodyAt<{ inbox: { id: string } }>(inbox.sent).inbox.id;
  const rule = await fx.call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/rules`, "POST", { address: "support@example.com", departmentId });
  expect(statusAt(rule.sent)).toBe(201);
  return inboxId;
}

describe("comms hub", () => {
  it("reports the honest state: no mailbox, no number, WhatsApp unconfigured", async () => {
    const fx = fixture();
    const companyId = fx.makeCompany();
    const hub = await fx.call(`/api/companies/${companyId}/comms`, "GET");
    expect(statusAt(hub.sent)).toBe(200);
    const body = bodyAt<{
      email: { mailboxes: unknown[]; gmailSendCapPerDay: number; zohoFree: { priceInr: number; imap: boolean } };
      telegram: { notifierConfigured: boolean; webhookUrl: string; steps: Array<{ done: boolean; verifiable: boolean }> };
      whatsapp: { configured: boolean; rates: { marketingInr: number; utilityInr: number }; blockedReason: string };
      meet: { alternatives: Array<{ id: string }> };
      phone: { number: null; drafts: unknown[] };
    }>(hub.sent);
    expect(body.email.mailboxes).toEqual([]);
    expect(body.email.gmailSendCapPerDay).toBe(500);
    expect(body.email.zohoFree).toEqual(expect.objectContaining({ priceInr: 0, imap: false }));
    expect(body.telegram.notifierConfigured).toBe(false);
    expect(body.telegram.webhookUrl).toContain("sanremes-web.vercel.app/api/telegram/webhook");
    expect(body.telegram.steps.some((step) => step.verifiable && step.done)).toBe(false);
    expect(body.whatsapp.configured).toBe(false);
    expect(body.whatsapp.rates.marketingInr).toBe(0.8631);
    expect(body.whatsapp.rates.utilityInr).toBe(0.115);
    expect(body.whatsapp.blockedReason).toContain("never uses unofficial automation");
    expect(body.meet.alternatives.map((entry) => entry.id)).toEqual(["jitsi", "meet", "teams", "zoom"]);
    expect(body.phone.number).toBeNull();
  });

  it("answers 404 for an unknown company and PASS for other paths", async () => {
    const fx = fixture();
    const missing = await fx.call("/api/companies/nope/comms", "GET");
    expect(statusAt(missing.sent)).toBe(404);
    const other = await fx.call("/api/companies", "GET");
    expect(other.out).toBe(PASS);
    expect(other.sent).toEqual([]);
  });
});

describe("shared inbox", () => {
  it("routes a message to its department, then drafts, approves and sends it", async () => {
    const fx = fixture();
    const companyId = fx.makeCompany();
    const dept = fx.makeDepartment(companyId, "Support");
    const inboxId = await makeInbox(fx, companyId, dept.id);
    const recorded = await fx.call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/messages`, "POST", {
      from: "customer@example.com", to: "support@example.com", subject: "Order late", text: "Where is my order?",
    });
    expect(statusAt(recorded.sent)).toBe(201);
    const message = bodyAt<{ message: { id: string; routed: boolean; departmentName: string; source: string } }>(recorded.sent).message;
    expect(message.routed).toBe(true);
    expect(message.departmentName).toBe("Support");
    expect(message.source).toBe("manual-test");
    const unrouted = await fx.call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/messages`, "POST", {
      from: "someone@example.com", to: "hello@example.com", subject: "Hi", text: "hello",
    });
    expect(bodyAt<{ message: { routed: boolean } }>(unrouted.sent).message.routed).toBe(false);

    const drafted = await fx.call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/drafts`, "POST", {
      messageId: message.id, to: "customer@example.com", subject: "Re: Order late", text: "It ships today.", departmentId: dept.id, authorRole: "Support",
    });
    expect(statusAt(drafted.sent)).toBe(201);
    const draftId = bodyAt<{ draft: { id: string; status: string } }>(drafted.sent).draft.id;
    const tooEarly = await fx.call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/drafts/${draftId}/send`, "POST", { fromAddress: "support@example.com" });
    expect(statusAt(tooEarly.sent)).toBe(400);
    const approved = await fx.call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/drafts/${draftId}/approve`, "POST", {});
    expect(statusAt(approved.sent)).toBe(200);
    expect(bodyAt<{ draft: { status: string } }>(approved.sent).draft.status).toBe("approved");
    const sent = await fx.call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/drafts/${draftId}/send`, "POST", { fromAddress: "support@example.com" });
    expect(statusAt(sent.sent)).toBe(200);
    expect(bodyAt<{ draft: { status: string; sentMessageId: string } }>(sent.sent).draft).toEqual(expect.objectContaining({ status: "sent", sentMessageId: "smtp-1" }));
    expect(fx.sentMail).toHaveLength(1);
    expect(fx.sentMail[0]).toEqual({ from: "support@example.com", to: "customer@example.com", subject: "Re: Order late", text: "It ships today." });
  });

  it("refuses a real send with no connected mailbox and marks the draft blocked, never faking it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-comms-routes-real-"));
    const companies = new CompanyStore({ dataDir: dir, now: () => 1000 });
    const departments = new DepartmentStore({ dataDir: dir, now: () => 1000 });
    const store = new CommsStore({ dataDir: dir, now: () => 1000 });
    const handler = createCommsRoutes({ companies, departments, store, dataDir: dir });
    const call = async (path: string, method: string, body?: unknown) => {
      const sent: Sent = [];
      await handler({
        req: { headers: { "content-type": "application/json" } } as unknown as IncomingMessage,
        res: {} as ServerResponse,
        url: new URL(`http://localhost${path}`),
        path,
        method,
        auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth,
        json: ((_res: ServerResponse, status: number, response: unknown) => { sent.push({ status, body: response }); }) as RouteContext["json"],
        readBody: (async () => body) as RouteContext["readBody"],
      });
      return { sent };
    };
    const created = companies.create({ goal: "run a shop", packId: "software", proposal });
    if ("error" in created) throw new Error(created.error);
    const inbox = store.createInbox(created.id, { name: "Support", addresses: ["support@example.com"] });
    if ("error" in inbox) throw new Error(inbox.error);
    const draft = store.createDraft(inbox.id, { to: "customer@example.com", subject: "Re: Hi", text: "Hello." });
    if ("error" in draft) throw new Error(draft.error);
    store.setDraftStatus(inbox.id, draft.id, "approved");
    const sent = await call(`/api/companies/${created.id}/comms/inboxes/${inbox.id}/drafts/${draft.id}/send`, "POST", { fromAddress: "support@example.com" });
    expect(statusAt(sent.sent)).toBe(503);
    const body = bodyAt<{ draft: { status: string; sendError: string }; error: string }>(sent.sent);
    expect(body.draft.status).toBe("blocked");
    expect(body.error).toContain("No mailbox support@example.com is connected");
    expect(body.draft.sendError).toContain("nothing was sent");
  });
});

describe("whatsapp", () => {
  it("shows the cost before sending and hard-stops the send", async () => {
    const fx = fixture();
    const companyId = fx.makeCompany();
    const estimate = await fx.call(`/api/companies/${companyId}/comms/whatsapp/estimate`, "POST", { kind: "marketing", count: 100 });
    expect(statusAt(estimate.sent)).toBe(200);
    expect(bodyAt<{ estimate: { totalInr: number; billable: number } }>(estimate.sent).estimate).toEqual(expect.objectContaining({ totalInr: 86.31, billable: 100 }));
    const free = await fx.call(`/api/companies/${companyId}/comms/whatsapp/estimate`, "POST", { kind: "utility", count: 500 });
    expect(bodyAt<{ estimate: { totalInr: number } }>(free.sent).estimate.totalInr).toBe(0);
    const send = await fx.call(`/api/companies/${companyId}/comms/whatsapp/send`, "POST", { kind: "marketing", count: 100 });
    expect(statusAt(send.sent)).toBe(409);
    const blocked = bodyAt<{ error: string; estimate: { totalInr: number } }>(send.sent);
    expect(blocked.error).toContain("not set up");
    expect(blocked.estimate.totalInr).toBe(86.31);
  });
});

describe("meetings and rooms", () => {
  it("creates a real Jitsi room URL and records notes on it", async () => {
    const fx = fixture();
    const companyId = fx.makeCompany();
    const dept = fx.makeDepartment(companyId, "Support");
    const created = await fx.call(`/api/companies/${companyId}/comms/meetings`, "POST", { title: "Weekly support standup", departmentId: dept.id });
    expect(statusAt(created.sent)).toBe(201);
    const meeting = bodyAt<{ meeting: { id: string; url: string; platform: string; departmentName: string }; joinHint: string }>(created.sent);
    expect(meeting.meeting.platform).toBe("jitsi");
    expect(meeting.meeting.url).toMatch(/^https:\/\/meet\.jit\.si\/weekly-support-standup-[a-z0-9]{8}$/);
    expect(meeting.meeting.departmentName).toBe("Support");
    expect(meeting.joinHint).toContain("no mic or camera");
    const noted = await fx.call(`/api/companies/${companyId}/comms/meetings/${meeting.meeting.id}`, "PATCH", { notes: "Decided: ship Friday." });
    expect(statusAt(noted.sent)).toBe(200);
    expect(bodyAt<{ meeting: { notes: string } }>(noted.sent).meeting.notes).toBe("Decided: ship Friday.");
    const listed = await fx.call(`/api/companies/${companyId}/comms/meetings`, "GET");
    expect(bodyAt<{ meetings: unknown[] }>(listed.sent).meetings).toHaveLength(1);
  });

  it("takes a Meet link only when it is really a Meet link", async () => {
    const fx = fixture();
    const companyId = fx.makeCompany();
    const wrong = await fx.call(`/api/companies/${companyId}/comms/meetings`, "POST", { title: "Call", platform: "meet", url: "https://zoom.us/j/123" });
    expect(statusAt(wrong.sent)).toBe(400);
    const right = await fx.call(`/api/companies/${companyId}/comms/meetings`, "POST", { title: "Call", platform: "meet", url: "https://meet.google.com/abc-defg-hij" });
    expect(statusAt(right.sent)).toBe(201);
    expect(bodyAt<{ meeting: { url: string } }>(right.sent).meeting.url).toBe("https://meet.google.com/abc-defg-hij");
  });

  it("ties a chat room to its department", async () => {
    const fx = fixture();
    const companyId = fx.makeCompany();
    const dept = fx.makeDepartment(companyId, "Support");
    const created = await fx.call(`/api/companies/${companyId}/comms/rooms`, "POST", { name: "Support room", departmentId: dept.id });
    expect(statusAt(created.sent)).toBe(201);
    const roomId = bodyAt<{ room: { id: string; departmentName: string } }>(created.sent).room.id;
    expect(bodyAt<{ room: { departmentName: string } }>(created.sent).room.departmentName).toBe("Support");
    const posted = await fx.call(`/api/companies/${companyId}/comms/rooms/${roomId}/messages`, "POST", { author: "Founder", text: "Triage first." });
    expect(statusAt(posted.sent)).toBe(201);
    const listed = await fx.call(`/api/companies/${companyId}/comms/rooms/${roomId}/messages`, "GET");
    expect(bodyAt<{ messages: unknown[] }>(listed.sent).messages).toHaveLength(1);
  });
});

describe("phone panel", () => {
  it("never shows a number and drafts the message for the founder to send", async () => {
    const fx = fixture();
    const companyId = fx.makeCompany();
    const drafted = await fx.call(`/api/companies/${companyId}/comms/phone/drafts`, "POST", { kind: "sms", toName: "Priya", text: "Your order is ready for pickup." });
    expect(statusAt(drafted.sent)).toBe(201);
    const phone = await fx.call(`/api/companies/${companyId}/comms/phone`, "GET");
    expect(statusAt(phone.sent)).toBe(200);
    const body = bodyAt<{ phone: { number: null; upgrade: { plivo: { numberInrPerMonth: number; callInrPerMin: number }; googleVoice: string }; drafts: unknown[] } }>(phone.sent);
    expect(body.phone.number).toBeNull();
    expect(body.phone.upgrade.plivo.numberInrPerMonth).toBe(200);
    expect(body.phone.upgrade.plivo.callInrPerMin).toBe(0.38);
    expect(body.phone.upgrade.googleVoice).toContain("not available in India");
    expect(body.phone.drafts).toHaveLength(1);
  });
});
