import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DepartmentStore } from "./departments.ts";

function fixture() {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-departments-"));
  const workspaceRoot = mkdtempSync(join(tmpdir(), "sanremes-departments-work-"));
  const store = new DepartmentStore({ dataDir, now: () => 1000 });
  return { dataDir, workspaceRoot, store };
}

describe("DepartmentStore", () => {
  it("seeds a shop company from its field pack", () => {
    const { store } = fixture();
    const seeded = store.createForCompany("c1", "shop");
    expect("error" in seeded).toBe(false);
    if ("error" in seeded) return;
    expect(seeded).toHaveLength(6);
    expect(seeded.map((dept) => dept.name)).toContain("Sales & Stock");
    expect(seeded.map((dept) => dept.name)).toContain("Purchasing & Suppliers");
    for (const dept of seeded) {
      expect(dept.companyId).toBe("c1");
      expect(dept.field).toBe("shop");
      expect(dept.status).toBe("doing");
      expect(dept.currentWork).toBeTruthy();
      expect(dept.roles.length).toBeGreaterThanOrEqual(1);
      expect(dept.starterWorkflows).toHaveLength(1);
      expect(dept.kpis.length).toBeGreaterThanOrEqual(3);
      expect(dept.handoffs).toEqual([]);
    }
    const sales = seeded.find((dept) => dept.name === "Sales & Stock")!;
    expect(sales.roles[0]?.botTemplateId).toBeTruthy();
    expect(sales.roles[0]?.allowedTools.length).toBeGreaterThanOrEqual(1);
    expect(sales.roles[0]?.checklist.length).toBeGreaterThanOrEqual(1);
    expect(store.list("c1")).toHaveLength(6);
    expect(store.list("other")).toHaveLength(0);
  });

  it("refuses an unknown field pack", () => {
    const { store } = fixture();
    const seeded = store.createForCompany("c1", "nope" as never);
    expect(seeded).toEqual({ error: "unknown field pack: nope" });
  });

  it("creates, updates, and removes a single department", () => {
    const { store } = fixture();
    const created = store.create("c1", { name: "Custom Dept", goal: "Do custom work.", field: "services", lead: "Custom Lead" });
    expect("error" in created).toBe(false);
    if ("error" in created) return;
    expect(created.status).toBe("doing");
    expect(store.get("c1", created.id)?.name).toBe("Custom Dept");
    const blocked = store.setStatus("c1", created.id, { status: "blocked", currentWork: "Waiting on the supplier." });
    expect("error" in blocked).toBe(false);
    if ("error" in blocked) return;
    expect(blocked.status).toBe("blocked");
    expect(blocked.currentWork).toBe("Waiting on the supplier.");
    const done = store.setStatus("c1", created.id, { status: "done" });
    expect("error" in done).toBe(false);
    if ("error" in done) return;
    expect(done.status).toBe("done");
    expect(done.currentWork).toBe("Waiting on the supplier.");
    expect(store.setStatus("c1", created.id, { status: "nope" as never })).toEqual({ error: "status must be doing, done or blocked" });
    const removed = store.remove("c1", created.id);
    expect("error" in removed).toBe(false);
    expect(store.get("c1", created.id)).toBeNull();
    expect(store.create("c1", { name: "", goal: "x", field: "shop" })).toEqual({ error: "name must be a non-empty string" });
    expect(store.create("c1", { name: "X", goal: "x", field: "nope" as never })).toEqual(
      { error: "field must be a marketing-agency, saas, shop, clinic, restaurant, school or services pack" },
    );
  });

  it("records a handoff on both departments and completes it from either side", async () => {
    const { store } = fixture();
    const seeded = store.createForCompany("c1", "shop");
    expect("error" in seeded).toBe(false);
    if ("error" in seeded) return;
    const marketing = seeded.find((dept) => dept.name === "Marketing & Promotions")!;
    const sales = seeded.find((dept) => dept.name === "Sales & Stock")!;
    const moved = await store.handoff("c1", marketing.id, { toDepartmentId: sales.id, task: "Check stock for the weekend offer." });
    expect("error" in moved).toBe(false);
    if ("error" in moved) return;
    expect(moved.handoff.status).toBe("sent");
    expect(moved.from.handoffs).toHaveLength(1);
    expect(moved.to.handoffs).toHaveLength(1);
    expect(moved.to.handoffs[0]?.status).toBe("received");
    expect(moved.to.handoffs[0]?.id).toBe(moved.handoff.id);
    const done = store.completeHandoff("c1", sales.id, moved.handoff.id);
    expect("error" in done).toBe(false);
    if ("error" in done) return;
    expect(done.status).toBe("done");
    expect(store.get("c1", marketing.id)?.handoffs[0]?.status).toBe("done");
    expect(store.get("c1", sales.id)?.handoffs[0]?.status).toBe("done");
    expect(await store.handoff("c1", marketing.id, { toDepartmentId: marketing.id, task: "Self." })).toEqual(
      { error: "a department cannot hand off to itself" },
    );
  });

  it("refuses a handoff while the sending role's checklist is unfinished", async () => {
    const { store } = fixture();
    const seeded = store.createForCompany("c1", "shop");
    expect("error" in seeded).toBe(false);
    if ("error" in seeded) return;
    const marketing = seeded.find((dept) => dept.name === "Marketing & Promotions")!;
    const sales = seeded.find((dept) => dept.name === "Sales & Stock")!;
    const role = marketing.roles[0]!;
    const partial = await store.handoff("c1", marketing.id, {
      toDepartmentId: sales.id,
      task: "Draft is ready.",
      role: role.role,
      checklistDone: role.checklist.slice(0, 1),
    });
    expect("error" in partial).toBe(true);
    if (!("error" in partial)) return;
    expect(partial.error.startsWith("checklist incomplete:")).toBe(true);
    const wrongTool = await store.handoff("c1", marketing.id, {
      toDepartmentId: sales.id,
      task: "Draft is ready.",
      role: role.role,
      checklistDone: role.checklist,
      toolsUsed: ["stripe", "not-a-tool"],
    });
    expect(wrongTool).toEqual({ error: `${role.role} may not use: stripe, not-a-tool` });
    const ok = await store.handoff("c1", marketing.id, {
      toDepartmentId: sales.id,
      task: "Draft is ready.",
      role: role.role,
      checklistDone: role.checklist,
      toolsUsed: role.allowedTools.slice(0, 1),
    });
    expect("error" in ok).toBe(false);
  });

  it("delivers handoff files into the receiving department's own folder", async () => {
    const { workspaceRoot, store } = fixture();
    writeFileSync(join(workspaceRoot, "weekend-offer-post.md"), "# Weekend offer\n", "utf8");
    const seeded = store.createForCompany("c1", "shop");
    expect("error" in seeded).toBe(false);
    if ("error" in seeded) return;
    const marketing = seeded.find((dept) => dept.name === "Marketing & Promotions")!;
    const sales = seeded.find((dept) => dept.name === "Sales & Stock")!;
    const moved = await store.handoff("c1", marketing.id, {
      toDepartmentId: sales.id,
      task: "Check stock for this post.",
      files: ["weekend-offer-post.md"],
    }, workspaceRoot);
    expect("error" in moved).toBe(false);
    if ("error" in moved) return;
    expect(moved.handoff.deliveredFiles).toHaveLength(1);
    const landed = moved.handoff.deliveredFiles[0]!;
    expect(existsSync(landed)).toBe(true);
    expect(landed.includes("departments")).toBe(true);
    expect(landed.includes("sales-stock")).toBe(true);
    expect(readFileSync(landed, "utf8")).toBe("# Weekend offer\n");
    expect(readFileSync(join(workspaceRoot, "weekend-offer-post.md"), "utf8")).toBe("# Weekend offer\n");
    const missing = await store.handoff("c1", marketing.id, {
      toDepartmentId: sales.id,
      task: "Missing file.",
      files: ["no-such-file.md"],
    }, workspaceRoot);
    expect(missing).toEqual({ error: "no such file: no-such-file.md" });
    const escape = await store.handoff("c1", marketing.id, {
      toDepartmentId: sales.id,
      task: "Escape.",
      files: ["../outside.md"],
    }, workspaceRoot);
    expect(escape).toEqual({ error: "file stays inside the company folder: ../outside.md" });
    const noRoot = await store.handoff("c1", marketing.id, {
      toDepartmentId: sales.id,
      task: "No root.",
      files: ["weekend-offer-post.md"],
    });
    expect(noRoot).toEqual({ error: "files need a company workspace folder" });
  });

  it("persists departments.json next to companies.json across instances", () => {
    const { dataDir, store } = fixture();
    store.createForCompany("c1", "clinic");
    expect(existsSync(join(dataDir, "departments.json"))).toBe(true);
    const again = new DepartmentStore({ dataDir, now: () => 2000 });
    expect(again.list("c1").map((dept) => dept.name)).toContain("Front Desk & Care");
    expect(again.list("c1").map((dept) => dept.name)).toContain("Pharmacy & Stock");
  });
});
