import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMemoryBridge } from "../memory-bridge.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createMemoryBridgeRoutes } from "./memory-bridge.ts";
import { PASS, type RouteContext } from "./table.ts";

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bridge-routes-"));
  mkdirSync(join(dir, "notes"), { recursive: true });
  writeFileSync(join(dir, "notes", "onboarding.md"), "# Onboarding\nThe deploy runs on Fridays.\n");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function setup() {
  const bridge = createMemoryBridge();
  const route = createMemoryBridgeRoutes({ bridge });
  let body: unknown;
  const call = async (method: string, path: string, payload?: unknown) => {
    body = payload;
    const sent: { status?: number; body?: unknown } = {};
    const url = new URL(path, "http://127.0.0.1");
    const out = await route({
      req: {} as IncomingMessage, res: {} as ServerResponse, url, path: url.pathname, method,
      auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth, readBody: (async () => body) as RouteContext["readBody"],
      json: ((_res: ServerResponse, status: number, value: unknown) => { sent.status = status; sent.body = value; }) as RouteContext["json"],
    });
    return { out, ...sent };
  };
  return { call };
}

describe("memory-bridge routes", () => {
  it("approves a folder, then searches and reads it", async () => {
    const { call } = setup();
    const approved = await call("POST", "/api/memory-bridge/approve", { path: join(dir, "notes") });
    expect(approved.status).toBe(200);
    const folderId = (approved.body as { folder: { id: string } }).folder.id;
    const searched = await call("GET", `/api/memory-bridge/search?folderId=${folderId}&q=deploy fridays`);
    expect((searched.body as { matches: { file: string }[] }).matches).toHaveLength(1);
    const read = await call("GET", `/api/memory-bridge/read?folderId=${folderId}&file=onboarding.md`);
    expect((read.body as { content: string }).content).toContain("# Onboarding");
    const folders = await call("GET", "/api/memory-bridge/folders");
    expect((folders.body as { folders: unknown[] }).folders).toHaveLength(1);
  });

  it("refuses search on an unapproved folder and traversal reads", async () => {
    const { call } = setup();
    const approved = await call("POST", "/api/memory-bridge/approve", { path: join(dir, "notes") });
    const folderId = (approved.body as { folder: { id: string } }).folder.id;
    expect((await call("GET", "/api/memory-bridge/search?folderId=nope&q=deploy")).status).toBe(404);
    expect((await call("GET", `/api/memory-bridge/read?folderId=${folderId}&file=../secret.txt`)).status).toBe(400);
  });

  it("refuses to approve a missing path and revokes", async () => {
    const { call } = setup();
    expect((await call("POST", "/api/memory-bridge/approve", { path: join(dir, "nope") })).status).toBe(400);
    const approved = await call("POST", "/api/memory-bridge/approve", { path: join(dir, "notes") });
    const folderId = (approved.body as { folder: { id: string } }).folder.id;
    expect((await call("POST", "/api/memory-bridge/revoke", { id: folderId })).status).toBe(200);
    expect((await call("GET", `/api/memory-bridge/search?folderId=${folderId}&q=deploy`)).status).toBe(404);
  });

  it("passes unknown paths", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/memory-bridge/nope")).out).toBe(PASS);
  });
});
