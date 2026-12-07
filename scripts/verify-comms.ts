// Scripted end-to-end check for the company Comms Hub: shared inbox routing,
// draft → approve → send (real sender, no mailbox in this environment, so the
// send must be refused with the exact reason), a Jitsi room URL checked live,
// WhatsApp cost figures, and Telegram bridge status. Prints one JSON summary.
// Run: node scripts/verify-comms.ts
import { mkdtempSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { RequestAuth } from "../server/request-auth.ts";
import { CompanyStore } from "../server/company-store.ts";
import { CommsStore } from "../server/comms-store.ts";
import { DepartmentStore } from "../server/departments.ts";
import { createCommsRoutes } from "../server/routes/comms.ts";
import type { RouteContext } from "../server/routes/table.ts";

const proposal = {
  mission: "Run a shop that sells online.",
  roles: [{ role: "Support", focus: "Answers customers." }],
  tools: [{ slug: "gmail", label: "Gmail", required: true }],
  firstMilestone: "First order answered in the room.",
};

type Sent = Array<{ status: number; body: unknown }>;
const results: Record<string, unknown> = { startedAt: new Date().toISOString() };

const dir = mkdtempSync(join(tmpdir(), "sanremes-verify-comms-"));
const companies = new CompanyStore({ dataDir: dir, now: () => Date.now() });
const departments = new DepartmentStore({ dataDir: dir, now: () => Date.now() });
const store = new CommsStore({ dataDir: dir, now: () => Date.now() });
// No sendMail dep: the real server/email/ sender runs, with no mailbox here.
const handler = createCommsRoutes({ companies, departments, store, dataDir: dir });

async function call(path: string, method: string, body?: unknown): Promise<Sent> {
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
  return sent;
}

const created = companies.create({ goal: "run a shop", packId: "software", proposal });
if ("error" in created) throw new Error(created.error);
const companyId = created.id;
const dept = departments.create(companyId, { name: "Support", goal: "Support for the shop", field: "shop", lead: "Asha" });
if ("error" in dept) throw new Error(dept.error);

const hub = await call(`/api/companies/${companyId}/comms`, "GET");
const hubBody = hub[0]!.body as { email: { mailboxes: unknown[] }; telegram: { notifierConfigured: boolean; steps: Array<{ label: string; done: boolean }> }; whatsapp: { configured: boolean }; phone: { number: null } };
results.hub = {
  status: hub[0]!.status,
  mailboxesConnected: (hubBody.email.mailboxes as unknown[]).length,
  telegramNotifierConfigured: hubBody.telegram.notifierConfigured,
  telegramStepsDone: hubBody.telegram.steps.filter((step) => step.done).length,
  telegramStepsTotal: hubBody.telegram.steps.length,
  whatsappConfigured: hubBody.whatsapp.configured,
  phoneNumber: hubBody.phone.number,
};

const inbox = await call(`/api/companies/${companyId}/comms/inboxes`, "POST", { name: "Support", addresses: ["support@example.com"] });
const inboxId = (inbox[0]!.body as { inbox: { id: string } }).inbox.id;
await call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/rules`, "POST", { address: "support@example.com", departmentId: dept.id });
const message = await call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/messages`, "POST", {
  from: "customer@example.com", to: "support@example.com", subject: "Order late", text: "Where is my order?",
});
const messageBody = message[0]!.body as { message: { routed: boolean; departmentName: string; source: string } };
results.sharedInbox = {
  recordStatus: message[0]!.status,
  routed: messageBody.message.routed,
  department: messageBody.message.departmentName,
  source: messageBody.message.source,
};

const draft = await call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/drafts`, "POST", {
  messageId: undefined, to: "customer@example.com", subject: "Re: Order late", text: "It ships today.",
});
const draftId = (draft[0]!.body as { draft: { id: string } }).draft.id;
const approved = await call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/drafts/${draftId}/approve`, "POST", {});
const send = await call(`/api/companies/${companyId}/comms/inboxes/${inboxId}/drafts/${draftId}/send`, "POST", { fromAddress: "support@example.com" });
const sendBody = send[0]!.body as { draft: { status: string; sendError: string }; error: string };
results.draftApproveSend = {
  draftStatus: draft[0]!.status,
  approveStatus: approved[0]!.status,
  sendStatus: send[0]!.status,
  draftStatusAfterSend: sendBody.draft.status,
  sendRefusal: sendBody.error,
  sentAnything: false,
};

const meeting = await call(`/api/companies/${companyId}/comms/meetings`, "POST", { title: "Weekly support standup", departmentId: dept.id });
const meetingBody = meeting[0]!.body as { meeting: { url: string } };
const roomUrl = meetingBody.meeting.url;
let jitsi: { url: string; httpStatus: number | null; error?: string };
try {
  const res = await fetch(roomUrl, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(20_000) });
  await res.text();
  jitsi = { url: roomUrl, httpStatus: res.status };
} catch (error) {
  jitsi = { url: roomUrl, httpStatus: null, error: error instanceof Error ? error.message : "fetch failed" };
}
results.jitsi = { createStatus: meeting[0]!.status, ...jitsi };

const marketing = await call(`/api/companies/${companyId}/comms/whatsapp/estimate`, "POST", { kind: "marketing", count: 100 });
const utility = await call(`/api/companies/${companyId}/comms/whatsapp/estimate`, "POST", { kind: "utility", count: 1500 });
const waSend = await call(`/api/companies/${companyId}/comms/whatsapp/send`, "POST", { kind: "marketing", count: 100 });
results.whatsapp = {
  marketing100TotalInr: (marketing[0]!.body as { estimate: { totalInr: number } }).estimate.totalInr,
  utility1500TotalInr: (utility[0]!.body as { estimate: { totalInr: number } }).estimate.totalInr,
  sendStatus: waSend[0]!.status,
  sendBlocked: (waSend[0]!.body as { error: string }).error.slice(0, 80),
};

const phone = await call(`/api/companies/${companyId}/comms/phone`, "GET");
results.phone = { status: phone[0]!.status, number: (phone[0]!.body as { phone: { number: null } }).phone.number };

results.dataDir = dir;
console.log(JSON.stringify(results, null, 2));
