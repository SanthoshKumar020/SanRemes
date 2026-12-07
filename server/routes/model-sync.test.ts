import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createModelSync, type ModelSyncBot } from "../model-sync.ts";
import { FREE_MODEL_PREFERENCE } from "../drivers/openrouter-free.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createModelSyncRoutes } from "./model-sync.ts";
import { PASS, type RouteContext } from "./table.ts";

const BOTS: ModelSyncBot[] = [{ id: "bot-1", name: "Atlas", model: "model-a" }];

function setup(setModel: (botId: string, model: string) => boolean = () => true) {
  const dir = mkdtempSync(join(tmpdir(), "model-sync-routes-"));
  const sync = createModelSync({
    listBots: () => BOTS,
    catalog: ["model-a", "model-b", ...FREE_MODEL_PREFERENCE],
    setModel,
    dataDir: dir,
    now: () => 1_000_000,
  });
  const route = createModelSyncRoutes({ sync });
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

const ROLES = {
  main: { provider: "openrouter", model: "model-a" },
  auxiliary: { provider: "openrouter", model: "model-b" },
  "sub-agent": { provider: "openrouter", model: "model-a" },
};

describe("model-sync routes", () => {
  it("reports presets, the active preset, assignments and bots", async () => {
    const { call } = setup();
    const status = await call("GET", "/api/model-sync");
    expect(status.status).toBe(200);
    expect((status.body as { activePresetId: string }).activePresetId).toBe("free");
    expect((status.body as { bots: ModelSyncBot[] }).bots).toEqual(BOTS);
    expect((status.body as { presets: Array<{ id: string }> }).presets.map((preset) => preset.id)).toContain("free");
  });

  it("creates a custom preset, activates it, and applies it across the fleet", async () => {
    const { call } = setup();
    const created = await call("POST", "/api/model-sync/presets", { name: "Team", roles: ROLES });
    expect(created.status).toBe(200);
    expect((created.body as { preset: { id: string } }).preset.id).toBe("team");
    const active = await call("POST", "/api/model-sync/active", { presetId: "team" });
    expect(active.status).toBe(200);
    const applied = await call("POST", "/api/model-sync/apply", { presetId: "team" });
    expect(applied.status).toBe(200);
    expect((applied.body as { applications: Array<{ status: string }> }).applications[0]?.status).toBe("applied");
  });

  it("assigns a bot to a role, and refuses an unknown bot", async () => {
    const { call } = setup();
    const assigned = await call("POST", "/api/model-sync/assign", { botId: "bot-1", role: "sub-agent" });
    expect(assigned.status).toBe(200);
    expect((assigned.body as { role: string }).role).toBe("sub-agent");
    const refused = await call("POST", "/api/model-sync/assign", { botId: "bot-9", role: "main" });
    expect(refused.status).toBe(400);
  });

  it("refuses a preset with an unknown provider or a missing name", async () => {
    const { call } = setup();
    const badProvider = await call("POST", "/api/model-sync/presets", {
      name: "Bad",
      roles: { ...ROLES, main: { provider: "nope", model: "model-a" } },
    });
    expect(badProvider.status).toBe(400);
    const noName = await call("POST", "/api/model-sync/presets", { name: "  ", roles: ROLES });
    expect(noName.status).toBe(400);
    const noPreset = await call("POST", "/api/model-sync/apply", { presetId: "nope" });
    expect(noPreset.status).toBe(404);
  });

  it("applies a pending application by id, and 404s otherwise", async () => {
    let wired = false;
    const { call } = setup(() => wired);
    const result = await call("POST", "/api/model-sync/apply", { presetId: "free" });
    const application = (result.body as { applications: Array<{ id: string; status: string }> }).applications[0]!;
    expect(application.status).toBe("pending");
    expect((await call("POST", "/api/model-sync/nope/apply")).status).toBe(404);
    wired = true;
    const applied = await call("POST", `/api/model-sync/${application.id}/apply`);
    expect(applied.status).toBe(200);
    expect((applied.body as { application: { status: string } }).application.status).toBe("applied");
  });

  it("passes unknown paths", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/model-sync/nope")).out).toBe(PASS);
  });
});
