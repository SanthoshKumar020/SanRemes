import { mkdtempSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { RequestAuth } from "../request-auth.ts";
import { CompanyStore } from "../company-store.ts";
import { createCompanyRoutes, companyToolRequestItems, type CompanyAuditEvent } from "./company.ts";
import { PASS, type RouteContext } from "./table.ts";

const proposal = {
  mission: "Run a software company to ship a booking app.",
  roles: [
    { role: "Coordinator", focus: "Owns the mission." },
    { role: "Developer", focus: "Writes the code." },
  ],
  tools: [{ slug: "github", label: "GitHub", required: true }],
  firstMilestone: "First working version in the room.",
};

function fixture() {
  const store = new CompanyStore({ dataDir: mkdtempSync(join(tmpdir(), "sanremes-company-routes-")), now: () => 1000 });
  const audits: CompanyAuditEvent[] = [];
  const handler = createCompanyRoutes({
    store,
    groups: () => [{ id: "g1", threadId: "t1" }],
    audit: (event) => { audits.push(event); },
  });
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
  return { store, audits, call };
}

describe("company routes", () => {
  it("runs the full flow: propose, accept, activate, list", async () => {
    const fx = fixture();
    const created = await fx.call("/api/companies", "POST", { goal: "ship a booking app", packId: "software", proposal });
    expect(created.sent[0]?.status).toBe(201);
    const id = created.sent[0]?.body.company.id as string;
    expect((await fx.call(`/api/companies/${id}/accept`, "POST", {})).sent[0]?.body.company.status).toBe("accepted");
    const activated = await fx.call(`/api/companies/${id}/activate`, "POST", {
      groupId: "g1",
      bots: [{ role: "Developer", botId: "b1" }],
      connections: [{ app: "github", appLabel: "GitHub", allowedRoles: ["Developer"] }],
    });
    expect(activated.sent[0]?.status).toBe(200);
    expect(activated.sent[0]?.body.company.status).toBe("active");
    expect(fx.audits.some((event) => event.action === "grant" && event.app === "github")).toBe(true);
    const listed = await fx.call("/api/companies", "GET");
    expect(listed.sent[0]?.body.companies).toHaveLength(1);
  });

  it("rejects activation before acceptance", async () => {
    const fx = fixture();
    const created = await fx.call("/api/companies", "POST", { goal: "ship a booking app", packId: "software", proposal });
    const id = created.sent[0]?.body.company.id as string;
    const activated = await fx.call(`/api/companies/${id}/activate`, "POST", { groupId: "g1", bots: [{ role: "Developer", botId: "b1" }] });
    expect(activated.sent[0]?.status).toBe(400);
  });

  it("raises a tool request, surfaces it as a Needs you item, and resolves it by connecting", async () => {
    const fx = fixture();
    const created = await fx.call("/api/companies", "POST", { goal: "ship a booking app", packId: "software", proposal });
    const id = created.sent[0]?.body.company.id as string;
    await fx.call(`/api/companies/${id}/accept`, "POST", {});
    await fx.call(`/api/companies/${id}/activate`, "POST", { groupId: "g1", bots: [{ role: "Developer", botId: "b1" }] });
    const raised = await fx.call(`/api/companies/${id}/tool-requests`, "POST", { botId: "b1", app: "github", appLabel: "GitHub", purpose: "open the PR" });
    expect(raised.sent[0]?.status).toBe(201);
    const items = companyToolRequestItems(fx.store, () => [{ id: "g1", threadId: "t1" }]);
    expect(items).toHaveLength(1);
    expect(items[0]?.kind).toBe("tool-request");
    if (items[0]?.kind === "tool-request") {
      expect(items[0].text).toBe("I need GitHub to open the PR.");
      expect(items[0].threadId).toBe("t1");
    }
    const requestId = raised.sent[0]?.body.request.id as string;
    const resolved = await fx.call(`/api/companies/${id}/tool-requests/${requestId}/resolve`, "POST", { decision: "connect" });
    expect(resolved.sent[0]?.status).toBe(200);
    expect(resolved.sent[0]?.body.company.connections).toHaveLength(1);
    expect(fx.audits.some((event) => event.action === "use" && event.detail === "I need GitHub to open the PR.")).toBe(true);
    expect(companyToolRequestItems(fx.store, () => [{ id: "g1", threadId: "t1" }])).toHaveLength(0);
  });

  it("rejects a bad resolve decision and an unknown company", async () => {
    const fx = fixture();
    const bad = await fx.call("/api/companies/nope/tool-requests/r1/resolve", "POST", { decision: "maybe" });
    expect(bad.sent[0]?.status).toBe(400);
    const missing = await fx.call("/api/companies/nope", "GET");
    expect(missing.sent[0]?.status).toBe(404);
  });

  it("revokes a connection and records its use through the endpoint", async () => {
    const fx = fixture();
    const created = await fx.call("/api/companies", "POST", { goal: "ship a booking app", packId: "software", proposal });
    const id = created.sent[0]?.body.company.id as string;
    await fx.call(`/api/companies/${id}/accept`, "POST", {});
    await fx.call(`/api/companies/${id}/activate`, "POST", {
      groupId: "g1",
      bots: [{ role: "Developer", botId: "b1" }],
      connections: [{ app: "github", appLabel: "GitHub", allowedRoles: ["Developer"] }],
    });
    const used = await fx.call(`/api/companies/${id}/connection-use`, "POST", { botId: "b1", app: "github", detail: "Developer used GitHub to open PR #42." });
    expect(used.sent[0]?.status).toBe(200);
    const revoked = await fx.call(`/api/companies/${id}/connections/github/revoke`, "POST", {});
    expect(revoked.sent[0]?.status).toBe(200);
    expect(revoked.sent[0]?.body.company.connections[0]?.revokedAt).toBe(1000);
    expect(fx.audits.some((event) => event.action === "revoke")).toBe(true);
    const audit = await fx.call(`/api/companies/${id}/audit`, "GET");
    expect(audit.sent[0]?.body.audit.some((entry: { action: string }) => entry.action === "use")).toBe(true);
  });

  it("binds a workspace folder with PATCH, and refuses bad roots", async () => {
    const fx = fixture();
    const created = await fx.call("/api/companies", "POST", { goal: "ship a booking app", packId: "software", proposal });
    const id = created.sent[0]?.body.company.id as string;
    const root = mkdtempSync(join(tmpdir(), "sanremes-company-patch-"));
    const updated = await fx.call(`/api/companies/${id}`, "PATCH", { workspaceRoot: root });
    expect(updated.sent[0]?.status).toBe(200);
    expect(updated.sent[0]?.body.company.workspaceRoot).toBe(root);
    const again = await fx.call(`/api/companies/${id}`, "GET");
    expect(again.sent[0]?.body.company.workspaceRoot).toBe(root);
    const relative = await fx.call(`/api/companies/${id}`, "PATCH", { workspaceRoot: "relative/path" });
    expect(relative.sent[0]?.status).toBe(400);
    const missing = await fx.call("/api/companies/nope", "PATCH", { workspaceRoot: root });
    expect(missing.sent[0]?.status).toBe(400);
    const wrongType = await fx.call(`/api/companies/${id}`, "PATCH", { workspaceRoot: 42 });
    expect(wrongType.sent[0]?.status).toBe(400);
  });

  it("grants a required tool connected late, idempotently, and refuses non-proposal tools", async () => {
    const fx = fixture();
    const created = await fx.call("/api/companies", "POST", { goal: "ship a booking app", packId: "software", proposal });
    const id = created.sent[0]?.body.company.id as string;
    await fx.call(`/api/companies/${id}/accept`, "POST", {});
    const early = await fx.call(`/api/companies/${id}/connections`, "POST", { app: "github", appLabel: "GitHub", allowedRoles: ["Developer"] });
    expect(early.sent[0]?.status).toBe(400);
    await fx.call(`/api/companies/${id}/activate`, "POST", { groupId: "g1", bots: [{ role: "Developer", botId: "b1" }] });
    const granted = await fx.call(`/api/companies/${id}/connections`, "POST", { app: "github", appLabel: "GitHub", allowedRoles: ["Developer", "Nobody"] });
    expect(granted.sent[0]?.status).toBe(200);
    expect(granted.sent[0]?.body.company.connections).toHaveLength(1);
    expect(granted.sent[0]?.body.company.connections[0]?.allowedRoles).toEqual(["Developer"]);
    const again = await fx.call(`/api/companies/${id}/connections`, "POST", { app: "github", appLabel: "GitHub", allowedRoles: ["Coordinator"] });
    expect(again.sent[0]?.body.company.connections).toHaveLength(1);
    expect(again.sent[0]?.body.company.connections[0]?.allowedRoles).toEqual(["Coordinator", "Developer"]);
    expect(fx.audits.some((event) => event.action === "grant" && event.app === "github")).toBe(true);
    const foreign = await fx.call(`/api/companies/${id}/connections`, "POST", { app: "stripe", appLabel: "Stripe", allowedRoles: ["Developer"] });
    expect(foreign.sent[0]?.status).toBe(400);
    const revoked = await fx.call(`/api/companies/${id}/connections/github/revoke`, "POST", {});
    expect(revoked.sent[0]?.status).toBe(200);
    const reconnected = await fx.call(`/api/companies/${id}/connections`, "POST", { app: "github", appLabel: "GitHub", allowedRoles: ["Developer"] });
    expect(reconnected.sent[0]?.body.company.connections.filter((grant: { revokedAt?: number }) => grant.revokedAt === undefined)).toHaveLength(1);
  });

  it("passes unknown paths through", async () => {
    const fx = fixture();
    const { out } = await fx.call("/api/companies-nope", "GET");
    expect(out).toBe(PASS);
  });
});
