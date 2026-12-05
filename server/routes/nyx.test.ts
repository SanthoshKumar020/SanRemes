import { mkdtempSync, rmSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createNyxStore } from "../nyx.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createNyxRoutes } from "./nyx.ts";
import { PASS, type RouteContext } from "./table.ts";

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nyx-routes-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function setup() {
  const store = createNyxStore({ filePath: join(dir, "nyx.json") });
  const route = createNyxRoutes({ store });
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

describe("nyx routes", () => {
  it("captures facts from text and lists them back", async () => {
    const { call } = setup();
    const captured = await call("POST", "/api/nyx/capture", { text: "I prefer morning standups. My city is Vaniyambadi.", source: "turn:1" });
    expect(captured.status).toBe(200);
    expect((captured.body as { facts: { value: string }[] }).facts.map((fact) => fact.value)).toEqual(["morning standups", "Vaniyambadi"]);
    expect((captured.body as { saved: boolean }).saved).toBe(true);
    const listed = await call("GET", "/api/nyx/facts");
    expect((listed.body as { count: number }).count).toBe(2);
    const searched = await call("GET", "/api/nyx/facts?q=morning");
    expect((searched.body as { count: number }).count).toBe(1);
    const bySubject = await call("GET", "/api/nyx/facts?subject=city");
    expect((bySubject.body as { count: number }).count).toBe(1);
  });

  it("refuses an empty capture", async () => {
    const { call } = setup();
    expect((await call("POST", "/api/nyx/capture", { text: "   " })).status).toBe(400);
  });

  it("passes unknown paths", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/nyx/nope")).out).toBe(PASS);
  });
});
