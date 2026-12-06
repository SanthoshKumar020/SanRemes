import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { json, readBody } from "../harness/http.ts";
import type { RequestAuth } from "../request-auth.ts";
import { removeTempDir } from "../testing/cleanup.ts";
import { createCompanionNodeRoutes } from "./companion-nodes.ts";
import { dispatchRoutes } from "./table.ts";

const servers: Server[] = [];
const scratch: string[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
});

type Caller = "owner" | "guest" | "phone" | "phone-wrong-device" | "phone-no-headers";

function authOf(caller: Caller): RequestAuth {
  if (caller === "phone" || caller === "phone-wrong-device" || caller === "phone-no-headers") {
    return { kind: "session", session: { id: "sess-1", label: "Pixel", scopes: ["client"] }, via: "bearer", scopes: ["client"] } as unknown as RequestAuth;
  }
  return { kind: "loopback", scopes: ["admin"] } as unknown as RequestAuth;
}

async function serve() {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-companion-routes-"));
  scratch.push(dataDir);
  const routes = [createCompanionNodeRoutes({
    dataDir,
    isOwner: (auth) => auth.scopes.includes("admin"),
    pairedDevices: () => [{ id: "sess-1", label: "Pixel" }],
  })];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const caller = (req.headers["x-test-caller"] as Caller | undefined) ?? "owner";
    if (caller === "phone") {
      req.headers["x-sanremes-companion"] = "1";
      req.headers["x-sanremes-companion-device"] = "sess-1";
    }
    if (caller === "phone-wrong-device") {
      req.headers["x-sanremes-companion"] = "1";
      req.headers["x-sanremes-companion-device"] = "sess-9";
    }
    const auth = caller === "guest"
      ? ({ kind: "loopback", scopes: ["client"] } as unknown as RequestAuth)
      : authOf(caller);
    if (!await dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth, json, readBody })) json(res, 404, {});
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (caller: Caller, method: string, path: string, body?: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { "x-test-caller": caller, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, body: await res.json() as Record<string, any> };
  };
  return { call };
}

describe("companion node routes", () => {
  it("registers a paired phone, lists it, and refuses an unpaired one", async () => {
    const { call } = await serve();
    expect((await call("owner", "GET", "/api/companion-nodes")).body).toEqual({ nodes: [] });
    const missing = await call("owner", "POST", "/api/companion-nodes/sess-9/register");
    expect(missing.status).toBe(404);
    const registered = await call("owner", "POST", "/api/companion-nodes/sess-1/register");
    expect(registered.status).toBe(201);
    expect(registered.body.node).toMatchObject({ id: "sess-1", label: "Pixel", enabled: true });
    const listed = await call("owner", "GET", "/api/companion-nodes");
    expect(listed.body.nodes).toHaveLength(1);
    const read = await call("owner", "GET", "/api/companion-nodes/sess-1");
    expect(read.body.node.id).toBe("sess-1");
    expect(read.body.actions).toEqual([]);
    const gone = await call("owner", "POST", "/api/companion-nodes/sess-1/unregister");
    expect(gone.body).toEqual({ ok: true });
    expect((await call("owner", "GET", "/api/companion-nodes")).body.nodes).toEqual([]);
  });

  it("holds an action for approval and runs the approve-collect-answer loop", async () => {
    const { call } = await serve();
    await call("owner", "POST", "/api/companion-nodes/sess-1/register");
    const noText = await call("owner", "POST", "/api/companion-nodes/sess-1/actions", { kind: "notify" });
    expect(noText.status).toBe(400);
    const badKind = await call("owner", "POST", "/api/companion-nodes/sess-1/actions", { kind: "photograph" });
    expect(badKind.status).toBe(400);
    const asked = await call("owner", "POST", "/api/companion-nodes/sess-1/actions", { kind: "report" });
    expect(asked.status).toBe(201);
    expect(asked.body.action).toMatchObject({ kind: "report", status: "awaiting-approval" });
    const actionId = asked.body.action.id as string;

    expect((await call("phone", "GET", "/api/companion-nodes/me/actions")).body.actions).toEqual([]);
    const approved = await call("owner", "POST", `/api/companion-nodes/sess-1/actions/${actionId}/approve`);
    expect(approved.body.action.status).toBe("approved");
    const collected = await call("phone", "GET", "/api/companion-nodes/me/actions");
    expect(collected.body.actions).toHaveLength(1);
    expect(collected.body.actions[0].status).toBe("dispatched");
    expect((await call("phone", "GET", "/api/companion-nodes/me/actions")).body.actions).toEqual([]);
    const answered = await call("phone", "POST", `/api/companion-nodes/me/actions/${actionId}/result`, {
      ok: true, report: { online: true, batteryLevel: 0.61, reportedAt: Date.now() },
    });
    expect(answered.body.action).toMatchObject({ status: "done" });
    const read = await call("owner", "GET", "/api/companion-nodes/sess-1");
    expect(read.body.node.lastReport).toMatchObject({ batteryLevel: 0.61 });
  });

  it("denies an action, and an off node takes no new requests", async () => {
    const { call } = await serve();
    await call("owner", "POST", "/api/companion-nodes/sess-1/register");
    const asked = await call("owner", "POST", "/api/companion-nodes/sess-1/actions", { kind: "vibrate" });
    const denied = await call("owner", "POST", `/api/companion-nodes/sess-1/actions/${asked.body.action.id}/deny`);
    expect(denied.body.action.status).toBe("denied");
    const off = await call("owner", "POST", "/api/companion-nodes/sess-1/enable", { enabled: false });
    expect(off.body.node.enabled).toBe(false);
    const refused = await call("owner", "POST", "/api/companion-nodes/sess-1/actions", { kind: "ping" });
    expect(refused.status).toBe(409);
  });

  it("lets the phone register itself and report, but not as another device", async () => {
    const { call } = await serve();
    const registered = await call("phone", "POST", "/api/companion-nodes/me/register");
    expect(registered.status).toBe(201);
    expect(registered.body.node).toMatchObject({ id: "sess-1", label: "Pixel" });
    const reported = await call("phone", "POST", "/api/companion-nodes/me/report", { report: { online: true, batteryLevel: 0.5, reportedAt: Date.now() } });
    expect(reported.body.node.lastReport).toMatchObject({ batteryLevel: 0.5 });
    const me = await call("phone", "GET", "/api/companion-nodes/me");
    expect(me.body.node.id).toBe("sess-1");

    expect((await call("phone-wrong-device", "GET", "/api/companion-nodes/me")).status).toBe(403);
    expect((await call("phone-wrong-device", "POST", "/api/companion-nodes/me/register")).status).toBe(403);
    expect((await call("phone-no-headers", "GET", "/api/companion-nodes/me/actions")).status).toBe(403);
  });

  it("refuses guests on the owner routes and strangers on the phone routes", async () => {
    const { call } = await serve();
    expect((await call("guest", "GET", "/api/companion-nodes")).status).toBe(403);
    expect((await call("guest", "POST", "/api/companion-nodes/sess-1/register")).status).toBe(403);
    expect((await call("guest", "GET", "/api/companion-nodes/me")).status).toBe(403);
    expect((await call("guest", "POST", "/api/companion-nodes/me/register")).status).toBe(403);
  });

  it("passes other paths through", async () => {
    const { call } = await serve();
    expect((await call("owner", "GET", "/api/bots")).status).toBe(404);
  });
});
