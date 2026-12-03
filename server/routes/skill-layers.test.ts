import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createSkillLayers } from "../skill-layers.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createSkillLayersRoutes } from "./skill-layers.ts";
import { PASS, type RouteContext } from "./table.ts";

function setup() {
  const sources = new Map<string, string>([["penguin", "# Penguin\nConvert times."]]);
  const layers = createSkillLayers({
    listSources: () => [...sources.keys()],
    readSource: (name) => sources.get(name) ?? null,
    dataDir: mkdtempSync(join(tmpdir(), "skill-layers-routes-")),
    now: () => 1_000_000,
  });
  const route = createSkillLayersRoutes({ layers });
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
  return { call, sources };
}

describe("skill-layers routes", () => {
  it("lists sources, derivatives and updates", async () => {
    const { call } = setup();
    const status = await call("GET", "/api/skill-layers");
    expect(status.status).toBe(200);
    expect((status.body as { sources: string[] }).sources).toEqual(["penguin"]);
    expect((status.body as { derivatives: unknown[] }).derivatives).toEqual([]);
  });

  it("creates, updates, reviews three-way, resolves and deletes a derivative", async () => {
    const { call, sources } = setup();
    const created = await call("POST", "/api/skill-layers/penguin/derivative", { content: "# Penguin, mine\nConvert times, my way." });
    expect(created.status).toBe(200);
    const duplicate = await call("POST", "/api/skill-layers/penguin/derivative", { content: "again" });
    expect(duplicate.status).toBe(409);
    const updated = await call("PUT", "/api/skill-layers/penguin/derivative", { content: "# Penguin, mine v2\nConvert times, my way." });
    expect(updated.status).toBe(200);
    sources.set("penguin", "# Penguin\nConvert times. New rule.");
    const view = await call("GET", "/api/skill-layers/penguin/three-way");
    expect(view.status).toBe(200);
    expect((view.body as { threeWay: { sourceNew: string } }).threeWay.sourceNew).toContain("New rule");
    const noMergeText = await call("POST", "/api/skill-layers/penguin/resolve", { decision: "merge" });
    expect(noMergeText.status).toBe(400);
    const merged = await call("POST", "/api/skill-layers/penguin/resolve", { decision: "merge", merged: "# Penguin, merged\nMy way plus the new rule." });
    expect(merged.status).toBe(200);
    const removed = await call("DELETE", "/api/skill-layers/penguin/derivative");
    expect(removed.status).toBe(200);
    expect((await call("GET", "/api/skill-layers/penguin/three-way")).status).toBe(404);
  });

  it("refuses a bad decision and an unknown skill name", async () => {
    const { call } = setup();
    await call("POST", "/api/skill-layers/penguin/derivative", { content: "mine" });
    const badDecision = await call("POST", "/api/skill-layers/penguin/resolve", { decision: "auto" });
    expect(badDecision.status).toBe(400);
    expect((await call("GET", "/api/skill-layers/nope/three-way")).status).toBe(404);
    expect((await call("GET", "/api/skill-layers/../escape/three-way")).out).toBe(PASS);
  });

  it("passes unknown paths", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/skill-layers/nope")).out).toBe(PASS);
  });
});
