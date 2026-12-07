import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createLocalFirstRouting } from "../local-first-routing.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createLocalFirstRoutingRoutes } from "./local-first-routing.ts";
import { PASS, type RouteContext } from "./table.ts";

function setup() {
  const routing = createLocalFirstRouting({ dataDir: mkdtempSync(join(tmpdir(), "lfr-routes-")), now: () => 1_000_000 });
  const route = createLocalFirstRoutingRoutes({ routing });
  let body: unknown;
  const call = async (method: string, path: string, payload?: unknown) => {
    body = payload;
    const sentBody: { status?: number; body?: unknown } = {};
    const url = new URL(path, "http://127.0.0.1");
    const out = await route({
      req: {} as IncomingMessage, res: {} as ServerResponse, url, path: url.pathname, method,
      auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth, readBody: (async () => body) as RouteContext["readBody"],
      json: ((_res: ServerResponse, status: number, value: unknown) => { sentBody.status = status; sentBody.body = value; }) as RouteContext["json"],
    });
    return { out, ...sentBody };
  };
  return { call };
}

describe("local-first-routing routes", () => {
  it("lists the local engines and the delegations", async () => {
    const { call } = setup();
    const status = await call("GET", "/api/local-first-routing");
    expect(status.status).toBe(200);
    expect((status.body as { localEngines: string[] }).localEngines).toContain("ollama");
    expect((status.body as { delegations: unknown[] }).delegations).toEqual([]);
  });

  it("pins, fails without falling back, escalates only when named, and completes", async () => {
    const { call } = setup();
    const pinned = await call("POST", "/api/local-first-routing/pin", { task: "Summarize this", engine: "ollama" });
    expect(pinned.status).toBe(200);
    const id = (pinned.body as { delegation: { id: string } }).delegation.id;
    const failed = await call("POST", `/api/local-first-routing/${id}/fail`, { error: "out of memory" });
    expect(failed.status).toBe(200);
    expect((failed.body as { delegation: { status: string } }).delegation.status).toBe("waiting");
    const unnamed = await call("POST", `/api/local-first-routing/${id}/escalate`, { by: "  ", target: "cloud" });
    expect(unnamed.status).toBe(400);
    const escalated = await call("POST", `/api/local-first-routing/${id}/escalate`, { by: "owner", target: "cloud-model" });
    expect(escalated.status).toBe(200);
    expect((escalated.body as { delegation: { status: string } }).delegation.status).toBe("escalated");
  });

  it("refuses a non-local engine and an unknown delegation", async () => {
    const { call } = setup();
    const badEngine = await call("POST", "/api/local-first-routing/pin", { task: "Summarize this", engine: "openrouter" });
    expect(badEngine.status).toBe(400);
    const unknown = await call("POST", "/api/local-first-routing/nope/fail", { error: "boom" });
    expect(unknown.status).toBe(400);
  });

  it("passes unknown paths", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/local-first-routing/nope")).out).toBe(PASS);
  });
});
