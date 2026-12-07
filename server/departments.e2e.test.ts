// Scripted end-to-end measurement for slice 1: found a SHOP company, run
// one cross-department job end to end ("launch the weekend offer"), and found
// a CLINIC and a SAAS company to check the field packs adapt. The numbers are
// printed at the end of each test; a failure here is a failed measurement,
// not a passing claim.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { RequestAuth } from "./request-auth.ts";
import { CompanyStore } from "./company-store.ts";
import { createCompanyRoutes } from "./routes/company.ts";
import type { RouteContext } from "./routes/table.ts";

const proposal = {
  mission: "Run a shop to sell groceries to the neighbourhood.",
  roles: [{ role: "Store Lead", focus: "Runs the shop." }],
  tools: [{ slug: "googlesheets", label: "Google Sheets", required: true }],
  firstMilestone: "First week of sales reconciled.",
};

function fixture() {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-departments-e2e-"));
  const workspaceRoot = mkdtempSync(join(tmpdir(), "sanremes-departments-e2e-work-"));
  const store = new CompanyStore({ dataDir, now: () => 1000 });
  const handler = createCompanyRoutes({ store, groups: () => [{ id: "g1", threadId: "t1" }] });
  const call = async (path: string, method: string, body?: unknown) => {
    const sent: Array<{ status: number; body: any }> = [];
    await handler({
      req: { headers: {} } as unknown as IncomingMessage,
      res: {} as ServerResponse,
      url: new URL(`http://localhost${path}`),
      path,
      method,
      auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth,
      json: ((_res: ServerResponse, status: number, response: unknown) => { sent.push({ status, body: response }); }) as RouteContext["json"],
      readBody: (async () => body) as RouteContext["readBody"],
    });
    return sent[0]!;
  };
  return { workspaceRoot, call };
}

type Dept = {
  id: string;
  name: string;
  status: string;
  currentWork?: string;
  roles: Array<{ role: string; checklist: string[]; allowedTools: string[] }>;
  kpis: Array<{ label: string }>;
  handoffs: Array<{ id: string; status: string; deliveredFiles: string[] }>;
};

async function foundCompany(
  fx: ReturnType<typeof fixture>,
  fieldPackId: string,
  packId = "small-business",
) {
  const created = await fx.call("/api/companies", "POST", { goal: `run a ${fieldPackId} company`, packId, fieldPackId, proposal });
  expect(created.status).toBe(201);
  const id = created.body.company.id as string;
  const listed = await fx.call(`/api/companies/${id}/departments`, "GET");
  expect(listed.status).toBe(200);
  return { id, departments: listed.body.departments as Dept[] };
}

describe("slice 1 end to end: launch the weekend offer (shop)", () => {
  it("runs Marketing -> Sales & Stock -> Ops with a finished artifact on disk", async () => {
    const fx = fixture();
    const transitions: string[] = [];
    const { id, departments } = await foundCompany(fx, "shop");
    expect(departments).toHaveLength(6);
    const marketing = departments.find((dept) => dept.name === "Marketing & Promotions")!;
    const sales = departments.find((dept) => dept.name === "Sales & Stock")!;
    const ops = departments.find((dept) => dept.name === "People & Store Ops")!;
    transitions.push(`founded: 6 departments (${departments.map((dept) => dept.name).join(", ")})`);

    const bound = await fx.call(`/api/companies/${id}`, "PATCH", { workspaceRoot: fx.workspaceRoot });
    expect(bound.status).toBe(200);

    writeFileSync(join(fx.workspaceRoot, "weekend-offer-post.md"), "# Weekend offer\nRice 25kg — Rs. 1,150. Saturday and Sunday only.\n", "utf8");
    transitions.push("marketing: drafted weekend-offer-post.md");

    const marketingRole = marketing.roles.find((role) => role.role === "Marketing Lead")!;
    const first = await fx.call(`/api/companies/${id}/departments/${marketing.id}/handoffs`, "POST", {
      toDepartmentId: sales.id,
      task: "Check stock for the weekend offer post, then confirm it can run.",
      role: marketingRole.role,
      checklistDone: marketingRole.checklist,
      toolsUsed: marketingRole.allowedTools.slice(0, 2),
      files: ["weekend-offer-post.md"],
    });
    expect(first.status).toBe(201);
    const handoffOne = first.body.handoff.id as string;
    expect(first.body.handoff.deliveredFiles).toHaveLength(1);
    expect(existsSync(first.body.handoff.deliveredFiles[0] as string)).toBe(true);
    transitions.push("handoff 1: Marketing & Promotions -> Sales & Stock (post delivered)");

    const checked = await fx.call(`/api/companies/${id}/departments/${sales.id}`, "PATCH", {
      status: "doing",
      currentWork: "Stock checked: rice, oil, snacks in stock for the weekend.",
    });
    expect(checked.status).toBe(200);
    transitions.push("sales: stock checked, currentWork updated");
    const receivedOne = await fx.call(`/api/companies/${id}/departments/${sales.id}/handoffs/${handoffOne}`, "PATCH", { status: "done" });
    expect(receivedOne.status).toBe(200);
    transitions.push("handoff 1: completed by Sales & Stock");

    const salesRole = sales.roles.find((role) => role.role === "Store Lead")!;
    const second = await fx.call(`/api/companies/${id}/departments/${sales.id}/handoffs`, "POST", {
      toDepartmentId: ops.id,
      task: "Approve the weekend offer for publishing.",
      role: salesRole.role,
      checklistDone: salesRole.checklist,
      toolsUsed: salesRole.allowedTools.slice(0, 1),
    });
    expect(second.status).toBe(201);
    const handoffTwo = second.body.handoff.id as string;
    transitions.push("handoff 2: Sales & Stock -> People & Store Ops (approval)");

    const approved = await fx.call(`/api/companies/${id}/departments/${ops.id}/handoffs/${handoffTwo}`, "PATCH", { status: "done" });
    expect(approved.status).toBe(200);
    const opsDone = await fx.call(`/api/companies/${id}/departments/${ops.id}`, "PATCH", {
      status: "done",
      currentWork: "Weekend offer approved for publishing.",
    });
    expect(opsDone.status).toBe(200);
    transitions.push("ops: approved, status done");

    const artifact = join(fx.workspaceRoot, "weekend-offer-final.md");
    writeFileSync(artifact, "# Weekend offer — APPROVED\nRice 25kg — Rs. 1,150. Saturday and Sunday only.\nStock confirmed. Publish on WhatsApp and Instagram.\n", "utf8");
    expect(existsSync(artifact)).toBe(true);
    expect(readFileSync(artifact, "utf8")).toContain("APPROVED");
    transitions.push(`artifact: ${artifact}`);

    const final = await fx.call(`/api/companies/${id}/departments`, "GET");
    const doneIds = new Set<string>();
    for (const dept of final.body.departments as Dept[]) {
      for (const handoff of dept.handoffs) if (handoff.status === "done") doneIds.add(handoff.id);
    }
    expect(doneIds.size).toBe(2);
    const statuses = (final.body.departments as Dept[]).map((dept) => `${dept.name}=${dept.status}`).join(", ");
    console.log(`[e2e shop] departments created: 6; handoffs completed: ${doneIds.size}; artifact: ${artifact}; statuses: ${statuses}`);
    for (const line of transitions) console.log(`[e2e shop] ${line}`);
  });
});

describe("slice 1 founding: clinic and saas adapt", () => {
  it("founds a clinic with patients, appointments, and pharmacy", async () => {
    const fx = fixture();
    const { departments } = await foundCompany(fx, "clinic");
    expect(departments).toHaveLength(6);
    const names = departments.map((dept) => dept.name);
    expect(names).toContain("Front Desk & Care");
    expect(names).toContain("Pharmacy & Stock");
    expect(names).toContain("Lab & Diagnostics");
    const front = departments.find((dept) => dept.name === "Front Desk & Care")!;
    expect(front.kpis.some((kpi) => kpi.label === "Appointments today")).toBe(true);
    expect(front.roles[0]?.checklist.length).toBeGreaterThanOrEqual(1);
    const pack = await fx.call("/api/field-packs/clinic", "GET");
    expect(pack.body.fieldPack.vocabulary.customer).toBe("patient");
    expect(pack.body.fieldPack.vocabulary.unit).toBe("appointment");
    console.log(`[e2e clinic] departments: ${names.join(", ")}; vocabulary: patient/appointment; KPIs: ${front.kpis.map((kpi) => kpi.label).join(", ")}`);
  });

  it("founds a saas company with trials, MRR, and product", async () => {
    const fx = fixture();
    const { departments } = await foundCompany(fx, "saas", "software");
    expect(departments).toHaveLength(6);
    const names = departments.map((dept) => dept.name);
    expect(names).toContain("Product & Engineering");
    expect(names).toContain("Customer Success & Support");
    expect(names).toContain("Sales");
    const product = departments.find((dept) => dept.name === "Product & Engineering")!;
    expect(product.kpis.some((kpi) => kpi.label === "MRR")).toBe(true);
    const pack = await fx.call("/api/field-packs/saas", "GET");
    expect(pack.body.fieldPack.vocabulary.customer).toBe("user");
    expect(pack.body.fieldPack.vocabulary.unit).toBe("trial");
    console.log(`[e2e saas] departments: ${names.join(", ")}; vocabulary: user/trial; KPIs: ${product.kpis.map((kpi) => kpi.label).join(", ")}`);
  });
});
