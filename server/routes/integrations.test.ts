import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { RequestAuth } from "../request-auth.ts";
import { CompanyStore } from "../company-store.ts";
import { createIntegrationsRoutes } from "./integrations.ts";
import { PASS, type RouteContext } from "./table.ts";

const proposal = {
  mission: "Run a software company to ship a booking app.",
  roles: [{ role: "Developer", focus: "Writes the code." }],
  tools: [{ slug: "github", label: "GitHub", required: true }],
  firstMilestone: "First working version in the room.",
};

type Sent = Array<{ status: number; body: unknown }>;

/** The first reply's body, typed by the caller. */
const bodyAt = <T>(sent: Sent): T => sent[0]!.body as T;
const statusAt = (sent: Sent): number => sent[0]!.status;

function fakeFetch() {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl = async (url: string, init: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    const parsed = new URL(url);
    const key = `${init.method ?? "GET"} ${parsed.hostname}${parsed.pathname}`;
    const routes: Record<string, { status: number; body: unknown }> = {
      "GET api.vercel.com/v2/user": { status: 200, body: { user: { id: "u1", username: "santo", name: "Santhoshkumar" } } },
      "GET api.vercel.com/v9/projects": { status: 200, body: { projects: [{ id: "prj_1", name: "shop" }] } },
      "GET api.vercel.com/v6/deployments": { status: 200, body: { deployments: [] } },
      "POST api.vercel.com/v13/deployments": { status: 200, body: { id: "dpl_1", name: "shop", url: "shop-abc.vercel.app", readyState: "BUILDING", projectId: "prj_1" } },
      "GET api.vercel.com/v13/deployments/dpl_1": { status: 200, body: { id: "dpl_1", name: "shop", url: "shop-abc.vercel.app", readyState: "READY", projectId: "prj_1" } },
      "POST api.vercel.com/v10/projects/prj_1/env": { status: 200, body: { created: { id: "env_1", key: "API_KEY", type: "encrypted", target: ["preview"] } } },
      "GET api.github.com/user": { status: 200, body: { login: "SanthoshKumar020" } },
    };
    const route = routes[key];
    if (!route) return new Response(JSON.stringify({ error: { message: `no fake route for ${key}` } }), { status: 404 });
    return new Response(JSON.stringify(route.body), { status: route.status });
  };
  return { fetchImpl, calls };
}

function fakeGh() {
  return async (args: readonly string[]): Promise<{ code: number; stdout: string; stderr: string }> => {
    if (args[0] === "auth") return { code: 0, stdout: "Logged in to github.com account SanthoshKumar020", stderr: "" };
    if (args[0] === "repo" && args[1] === "list") {
      return { code: 0, stdout: JSON.stringify([{ nameWithOwner: "SanthoshKumar020/SanRemes", description: "Agent", url: "https://github.com/SanthoshKumar020/SanRemes", isPrivate: false, updatedAt: "2026-12-07T00:00:00Z" }]), stderr: "" };
    }
    if (args[0] === "repo" && args[1] === "clone") {
      const dir = args[3]!;
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "index.html"), "<h1>from repo</h1>");
      return { code: 0, stdout: "", stderr: "" };
    }
    return { code: 1, stdout: "", stderr: "unknown fake gh command" };
  };
}

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "sanremes-integrations-routes-"));
  const store = new CompanyStore({ dataDir: dir, now: () => 1000 });
  const { fetchImpl } = fakeFetch();
  const handler = createIntegrationsRoutes({ companies: store, dataDir: dir, now: () => 1000, fetchImpl, gh: fakeGh() });
  const call = async (path: string, method: string, body?: unknown) => {
    const sent: Sent = [];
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
  const makeCompany = (workspaceRoot?: string) => {
    const created = store.create({ goal: "ship a booking app", packId: "software", proposal });
    if ("error" in created) throw new Error(created.error);
    if (workspaceRoot) store.update(created.id, { workspaceRoot });
    return created.id;
  };
  return { dir, store, call, makeCompany };
}

describe("integrations routes", () => {
  it("hub lists the 42-tool catalog, the 6 local MCP servers on, and honest live status", async () => {
    const fx = fixture();
    const hub = await fx.call("/api/integrations", "GET");
    expect(statusAt(hub.sent)).toBe(200);
    const body = bodyAt<{ catalog: unknown[]; counts: Record<string, number>; mcp: { local: unknown[]; remote: unknown[] }; vercel: { connected: boolean }; github: { signedIn: boolean; account: string }; composio: { keyConfigured: boolean; triggers: string }; hobbyNote: string }>(hub.sent);
    expect(body.catalog).toHaveLength(42);
    expect(body.counts).toEqual({ "one-click": 16, token: 13, manual: 5, paid: 2, impossible: 6 });
    expect(body.mcp.local).toHaveLength(6);
    expect(body.mcp.remote).toHaveLength(14);
    expect(body.vercel.connected).toBe(false);
    expect(body.github).toEqual({ signedIn: true, account: "SanthoshKumar020" });
    expect(body.composio.keyConfigured).toBe(false);
    expect(body.composio.triggers).toContain("broker");
    expect(body.hobbyNote).toContain("non-commercial");
  });

  it("refuses a deploy while Vercel is disconnected, then connects and deploys the workspace", async () => {
    const fx = fixture();
    const site = mkdtempSync(join(tmpdir(), "sanremes-site-"));
    writeFileSync(join(site, "index.html"), "<h1>hello</h1>");
    const id = fx.makeCompany(site);
    const refused = await fx.call(`/api/companies/${id}/deployments`, "POST", { source: "workspace" });
    expect(statusAt(refused.sent)).toBe(503);
    expect(String(bodyAt<{ error: string }>(refused.sent).error)).toContain("not connected");
    const connected = await fx.call("/api/integrations/vercel/connect", "POST", { token: "vercel-token-value" });
    expect(statusAt(connected.sent)).toBe(200);
    expect(JSON.stringify(connected.sent)).not.toContain("vercel-token-value");
    const deployed = await fx.call(`/api/companies/${id}/deployments`, "POST", { source: "workspace" });
    expect(statusAt(deployed.sent)).toBe(201);
    const record = bodyAt<{ deployment: { id: string; url: string; status: string; projectName: string } }>(deployed.sent).deployment;
    expect(record.id).toBe("dpl_1");
    expect(record.url).toBe("https://shop-abc.vercel.app");
    expect(record.projectName).toBe("ship-a-booking-app");
    const listed = await fx.call(`/api/companies/${id}/deployments`, "GET");
    expect(bodyAt<{ deployments: unknown[] }>(listed.sent).deployments).toHaveLength(1);
    const refreshed = await fx.call(`/api/companies/${id}/deployments/dpl_1`, "GET");
    expect(bodyAt<{ deployment: { status: string } }>(refreshed.sent).deployment.status).toBe("READY");
  });

  it("deploys from a connected GitHub repo and records the repo on the deployment", async () => {
    const fx = fixture();
    await fx.call("/api/integrations/vercel/connect", "POST", { token: "vercel-token-value" });
    const id = fx.makeCompany();
    const deployed = await fx.call(`/api/companies/${id}/deployments`, "POST", { source: "repo", repo: "SanthoshKumar020/SanRemes" });
    expect(statusAt(deployed.sent)).toBe(201);
    const record = bodyAt<{ deployment: { repo: string; url: string } }>(deployed.sent).deployment;
    expect(record.repo).toBe("SanthoshKumar020/SanRemes");
    expect(record.url).toBe("https://shop-abc.vercel.app");
    const bad = await fx.call(`/api/companies/${id}/deployments`, "POST", { source: "repo", repo: "not a repo" });
    expect(statusAt(bad.sent)).toBe(400);
  });

  it("validates a GitHub PAT, lists repos, and disconnects", async () => {
    const fx = fixture();
    const connected = await fx.call("/api/integrations/github/connect", "POST", { token: "ghp_pat-value" });
    expect(statusAt(connected.sent)).toBe(200);
    expect(bodyAt<{ account: string }>(connected.sent).account).toBe("SanthoshKumar020");
    expect(JSON.stringify(connected.sent)).not.toContain("ghp_pat-value");
    const repos = await fx.call("/api/integrations/github/repos", "GET");
    expect(bodyAt<{ repos: Array<{ nameWithOwner: string }> }>(repos.sent).repos[0]?.nameWithOwner).toBe("SanthoshKumar020/SanRemes");
    const off = await fx.call("/api/integrations/github/disconnect", "POST", {});
    expect(bodyAt<{ connected: boolean }>(off.sent).connected).toBe(false);
  });

  it("sets env vars on a deployment's project without echoing the value", async () => {
    const fx = fixture();
    const site = mkdtempSync(join(tmpdir(), "sanremes-site-"));
    writeFileSync(join(site, "index.html"), "<h1>hello</h1>");
    const id = fx.makeCompany(site);
    await fx.call("/api/integrations/vercel/connect", "POST", { token: "vercel-token-value" });
    await fx.call(`/api/companies/${id}/deployments`, "POST", { source: "workspace" });
    const created = await fx.call(`/api/companies/${id}/deployments/dpl_1/env`, "POST", { key: "API_KEY", value: "shh-secret" });
    expect(statusAt(created.sent)).toBe(201);
    expect(JSON.stringify(created.sent)).not.toContain("shh-secret");
    expect(bodyAt<{ env: { key: string } }>(created.sent).env.key).toBe("API_KEY");
  });

  it("passes through unmatched paths", async () => {
    const fx = fixture();
    const out = await fx.call("/api/companies", "GET");
    expect(out.out).toBe(PASS);
  });
});
