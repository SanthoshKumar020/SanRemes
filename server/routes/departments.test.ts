import { mkdtempSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { RequestAuth } from "../request-auth.ts";
import { CompanyStore } from "../company-store.ts";
import { createCompanyRoutes } from "./company.ts";
import { PASS, type RouteContext } from "./table.ts";

const proposal = {
  mission: "Run a shop to sell groceries to the neighbourhood.",
  roles: [{ role: "Store Lead", focus: "Runs the shop." }],
  tools: [{ slug: "googlesheets", label: "Google Sheets", required: true }],
  firstMilestone: "First week of sales reconciled.",
};

function fixture() {
  const store = new CompanyStore({ dataDir: mkdtempSync(join(tmpdir(), "sanremes-department-routes-")), now: () => 1000 });
  const handler = createCompanyRoutes({
    store,
    groups: () => [{ id: "g1", threadId: "t1" }],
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
  return { store, call };
}

async function foundedShop(fx: ReturnType<typeof fixture>) {
  const created = await fx.call("/api/companies", "POST", { goal: "sell groceries", packId: "small-business", fieldPackId: "shop", proposal });
  expect(created.sent[0]?.status).toBe(201);
  return created.sent[0]?.body.company.id as string;
}

describe("department routes", () => {
  it("lists the field packs and one full pack", async () => {
    const fx = fixture();
    const packs = await fx.call("/api/field-packs", "GET");
    expect(packs.sent[0]?.status).toBe(200);
    expect(packs.sent[0]?.body.fieldPacks).toHaveLength(7);
    expect(packs.sent[0]?.body.fieldPacks.map((pack: { id: string }) => pack.id)).toContain("clinic");
    const shop = await fx.call("/api/field-packs/shop", "GET");
    expect(shop.sent[0]?.status).toBe(200);
    expect(shop.sent[0]?.body.fieldPack.departments).toHaveLength(6);
    expect(shop.sent[0]?.body.fieldPack.vocabulary.customer).toBe("customer");
    const missing = await fx.call("/api/field-packs/nope", "GET");
    expect(missing.sent[0]?.status).toBe(404);
  });

  it("seeds departments when a company is founded from a field pack", async () => {
    const fx = fixture();
    const id = await foundedShop(fx);
    const listed = await fx.call(`/api/companies/${id}/departments`, "GET");
    expect(listed.sent[0]?.status).toBe(200);
    expect(listed.sent[0]?.body.departments).toHaveLength(6);
    expect(listed.sent[0]?.body.departments.map((dept: { name: string }) => dept.name)).toContain("Sales & Stock");
    const company = await fx.call(`/api/companies/${id}`, "GET");
    expect(company.sent[0]?.body.company.fieldPackId).toBe("shop");
  });

  it("rejects founding from an unknown field pack", async () => {
    const fx = fixture();
    const created = await fx.call("/api/companies", "POST", { goal: "sell groceries", packId: "small-business", fieldPackId: "nope", proposal });
    expect(created.sent[0]?.status).toBe(400);
    expect(fx.store.list()).toHaveLength(0);
  });

  it("creates, reads, updates, and removes a department", async () => {
    const fx = fixture();
    const id = await foundedShop(fx);
    const created = await fx.call(`/api/companies/${id}/departments`, "POST", { name: "Night Shift", goal: "Keep the shop open late.", field: "shop", lead: "Night Lead" });
    expect(created.sent[0]?.status).toBe(201);
    const deptId = created.sent[0]?.body.department.id as string;
    expect(created.sent[0]?.body.department.status).toBe("doing");
    const read = await fx.call(`/api/companies/${id}/departments/${deptId}`, "GET");
    expect(read.sent[0]?.body.department.name).toBe("Night Shift");
    const blocked = await fx.call(`/api/companies/${id}/departments/${deptId}`, "PATCH", { status: "blocked", currentWork: "Waiting on the night rota." });
    expect(blocked.sent[0]?.status).toBe(200);
    expect(blocked.sent[0]?.body.department.status).toBe("blocked");
    expect(blocked.sent[0]?.body.department.currentWork).toBe("Waiting on the night rota.");
    const bad = await fx.call(`/api/companies/${id}/departments/${deptId}`, "PATCH", { status: "nope" });
    expect(bad.sent[0]?.status).toBe(400);
    const removed = await fx.call(`/api/companies/${id}/departments/${deptId}`, "DELETE");
    expect(removed.sent[0]?.status).toBe(200);
    const gone = await fx.call(`/api/companies/${id}/departments/${deptId}`, "GET");
    expect(gone.sent[0]?.status).toBe(404);
    const missing = await fx.call("/api/companies/nope/departments", "GET");
    expect(missing.sent[0]?.status).toBe(404);
  });

  it("seeds a pack on demand and hands work between departments", async () => {
    const fx = fixture();
    const created = await fx.call("/api/companies", "POST", { goal: "run a clinic", packId: "small-business", proposal });
    const id = created.sent[0]?.body.company.id as string;
    const seeded = await fx.call(`/api/companies/${id}/departments`, "POST", { fieldPackId: "clinic" });
    expect(seeded.sent[0]?.status).toBe(201);
    expect(seeded.sent[0]?.body.departments).toHaveLength(6);
    const depts = seeded.sent[0]?.body.departments as Array<{ id: string; name: string }>;
    const front = depts.find((dept) => dept.name === "Front Desk & Care")!;
    const pharmacy = depts.find((dept) => dept.name === "Pharmacy & Stock")!;
    const moved = await fx.call(`/api/companies/${id}/departments/${front.id}/handoffs`, "POST", {
      toDepartmentId: pharmacy.id,
      task: "Check expiry for this week's prescriptions.",
    });
    expect(moved.sent[0]?.status).toBe(201);
    expect(moved.sent[0]?.body.handoff.status).toBe("sent");
    expect(moved.sent[0]?.body.to.handoffs).toHaveLength(1);
    expect(moved.sent[0]?.body.to.handoffs[0].status).toBe("received");
    const done = await fx.call(`/api/companies/${id}/departments/${pharmacy.id}/handoffs/${moved.sent[0]?.body.handoff.id}`, "PATCH", { status: "done" });
    expect(done.sent[0]?.status).toBe(200);
    expect(done.sent[0]?.body.handoff.status).toBe("done");
    const badTarget = await fx.call(`/api/companies/${id}/departments/${front.id}/handoffs`, "POST", { toDepartmentId: "nope", task: "x" });
    expect(badTarget.sent[0]?.status).toBe(400);
  });

  it("passes unknown paths through", async () => {
    const fx = fixture();
    const { out } = await fx.call("/api/companies-nope", "GET");
    expect(out).toBe(PASS);
  });
});
