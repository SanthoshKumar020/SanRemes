import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CompanyStore } from "./company-store.ts";

const proposal = {
  mission: "Run a software company to ship a booking app.",
  roles: [
    { role: "Coordinator", focus: "Owns the mission." },
    { role: "Developer", focus: "Writes the code." },
  ],
  tools: [{ slug: "github", label: "GitHub", required: true }],
  firstMilestone: "First working version in the room.",
};

function store() {
  return new CompanyStore({ dataDir: mkdtempSync(join(tmpdir(), "sanremes-company-")), now: () => 1000 });
}

describe("CompanyStore", () => {
  it("creates a company as proposed and lists it", () => {
    const companies = store();
    const created = companies.create({ goal: "ship a booking app", packId: "software", proposal });
    expect("error" in created).toBe(false);
    if ("error" in created) return;
    expect(created.status).toBe("proposed");
    expect(created.name).toContain("booking");
    expect(companies.list()).toHaveLength(1);
    expect(companies.get(created.id)?.goal).toBe("ship a booking app");
  });

  it("rejects an empty goal and an unknown pack", () => {
    const companies = store();
    expect(companies.create({ goal: "  ", packId: "software", proposal })).toEqual({ error: "goal must be a non-empty string" });
    expect(companies.create({ goal: "ship it", packId: "unknown" as never, proposal })).toEqual({ error: "packId must be software, data, marketing, student or small-business" });
  });

  it("creates companies from the student and small-business packs", () => {
    const companies = store();
    for (const packId of ["student", "small-business"] as const) {
      const created = companies.create({ goal: "help me out", packId, proposal });
      expect("error" in created).toBe(false);
      if ("error" in created) return;
      expect(created.packId).toBe(packId);
    }
    expect(companies.list()).toHaveLength(2);
  });

  it("accepts only from proposed, then activates with room, bots and grants", () => {
    const companies = store();
    const created = companies.create({ goal: "ship a booking app", packId: "software", proposal });
    if ("error" in created) throw new Error("create failed");
    expect(companies.activate(created.id, { groupId: "g1", bots: [{ role: "Developer", botId: "b1" }] })).toEqual({ error: "company is proposed, not accepted" });
    const accepted = companies.accept(created.id);
    expect("error" in accepted).toBe(false);
    const active = companies.activate(created.id, {
      groupId: "g1",
      bots: [{ role: "Developer", botId: "b1" }],
      connections: [{ app: "github", appLabel: "GitHub", allowedRoles: ["Developer"] }],
    });
    expect("error" in active).toBe(false);
    if ("error" in active) return;
    expect(active.status).toBe("active");
    expect(active.groupId).toBe("g1");
    expect(active.connections).toHaveLength(1);
    expect(active.audit.some((entry) => entry.action === "grant" && entry.app === "github")).toBe(true);
  });

  it("raises one open tool request per bot and app, and resolves it by connecting", () => {
    const companies = store();
    const created = companies.create({ goal: "ship a booking app", packId: "software", proposal });
    if ("error" in created) throw new Error("create failed");
    companies.accept(created.id);
    companies.activate(created.id, { groupId: "g1", bots: [{ role: "Developer", botId: "b1" }] });
    const first = companies.raiseToolRequest(created.id, { botId: "b1", app: "github", appLabel: "GitHub", purpose: "open the PR" });
    expect("error" in first).toBe(false);
    const second = companies.raiseToolRequest(created.id, { botId: "b1", app: "github", appLabel: "GitHub", purpose: "open the PR" });
    expect(second).toEqual(first);
    expect(companies.openToolRequests()).toHaveLength(1);
    if ("error" in first) return;
    const resolved = companies.resolveToolRequest(created.id, first.id, "connect");
    expect("error" in resolved).toBe(false);
    if ("error" in resolved) return;
    expect(resolved.toolRequests[0]?.status).toBe("connected");
    expect(resolved.connections.some((grant) => grant.app === "github" && grant.allowedRoles.includes("Developer"))).toBe(true);
    expect(resolved.audit.some((entry) => entry.action === "use" && entry.detail === "I need GitHub to open the PR.")).toBe(true);
    expect(companies.openToolRequests()).toHaveLength(0);
  });

  it("records fallback and skip without granting anything", () => {
    const companies = store();
    const created = companies.create({ goal: "ship a booking app", packId: "software", proposal });
    if ("error" in created) throw new Error("create failed");
    companies.accept(created.id);
    companies.activate(created.id, { groupId: "g1", bots: [{ role: "Developer", botId: "b1" }] });
    const request = companies.raiseToolRequest(created.id, { botId: "b1", app: "sentry", appLabel: "Sentry", purpose: "watch the release" });
    if ("error" in request) throw new Error("raise failed");
    const resolved = companies.resolveToolRequest(created.id, request.id, "fallback");
    if ("error" in resolved) throw new Error("resolve failed");
    expect(resolved.toolRequests[0]?.status).toBe("fallback");
    expect(resolved.connections).toHaveLength(0);
  });

  it("revokes a live grant and refuses connection use after revocation", () => {
    const companies = store();
    const created = companies.create({ goal: "ship a booking app", packId: "software", proposal });
    if ("error" in created) throw new Error("create failed");
    companies.accept(created.id);
    companies.activate(created.id, {
      groupId: "g1",
      bots: [{ role: "Developer", botId: "b1" }],
      connections: [{ app: "github", appLabel: "GitHub", allowedRoles: ["Developer"] }],
    });
    const used = companies.recordConnectionUse(created.id, { botId: "b1", app: "github", detail: "Developer used GitHub to open PR #42." });
    expect("error" in used).toBe(false);
    const revoked = companies.revokeConnection(created.id, "github");
    expect("error" in revoked).toBe(false);
    if ("error" in revoked) return;
    expect(revoked.connections[0]?.revokedAt).toBe(1000);
    expect(revoked.audit.some((entry) => entry.action === "revoke")).toBe(true);
    expect(companies.recordConnectionUse(created.id, { botId: "b1", app: "github", detail: "again" })).toEqual({ error: "no live connection to github" });
  });

  it("persists across instances over the same data dir", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-company-"));
    const first = new CompanyStore({ dataDir: dir, now: () => 1000 });
    const created = first.create({ goal: "ship a booking app", packId: "software", proposal });
    if ("error" in created) throw new Error("create failed");
    const second = new CompanyStore({ dataDir: dir, now: () => 1000 });
    expect(second.get(created.id)?.status).toBe("proposed");
  });
});
