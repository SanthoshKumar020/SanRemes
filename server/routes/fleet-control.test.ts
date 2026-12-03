import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { createFleetControl, type FleetBot } from "../fleet-control.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createFleetControlRoutes } from "./fleet-control.ts";
import { PASS, type RouteContext } from "./table.ts";

const BOTS: FleetBot[] = [{ id: "bot-1", name: "Atlas", model: "model-a" }];

function setup(setModel: (botId: string, model: string) => boolean = () => true) {
  const dir = mkdtempSync(join(tmpdir(), "fleet-routes-"));
  const sent: { chatId: string; text: string }[] = [];
  const control = createFleetControl({
    listBots: () => BOTS,
    catalog: ["model-a", "model-b"],
    setModel,
    notify: async (chatId, text) => { sent.push({ chatId, text }); },
    dataDir: dir,
    now: () => 1_000_000,
  });
  const route = createFleetControlRoutes({ control, chatId: "chat-1" });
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
  return { call, sent };
}

describe("fleet-control routes", () => {
  it("reports the fleet, catalog and changes", async () => {
    const { call } = setup();
    const status = await call("GET", "/api/fleet-control");
    expect(status.status).toBe(200);
    expect((status.body as { bots: FleetBot[] }).bots).toEqual(BOTS);
    expect((status.body as { catalog: string[] }).catalog).toEqual(["model-a", "model-b"]);
  });

  it("takes a Telegram command and confirms the change", async () => {
    const { call, sent } = setup();
    const result = await call("POST", "/api/fleet-control/command", { text: "/model Atlas model-b" });
    expect(result.status).toBe(200);
    expect((result.body as { reply: string }).reply).toBe("Atlas is now on model-b.");
    expect(sent).toEqual([{ chatId: "chat-1", text: "Atlas is now on model-b." }]);
  });

  it("answers /models without a bot store", async () => {
    const { call, sent } = setup();
    const result = await call("POST", "/api/fleet-control/command", { text: "/models" });
    expect(result.status).toBe(200);
    expect(sent[0]?.text).toContain("model-b");
  });

  it("refuses a command with no text or no chat id", async () => {
    const { call } = setup();
    expect((await call("POST", "/api/fleet-control/command", { text: "  " })).status).toBe(400);
    const route = createFleetControlRoutes({
      control: createFleetControl({ listBots: () => BOTS, catalog: ["model-a"], setModel: () => true, notify: async () => {}, dataDir: mkdtempSync(join(tmpdir(), "fleet-routes-")) }),
    });
    const sentBody: { status?: number; body?: unknown } = {};
    const out = await route({
      req: {} as IncomingMessage, res: {} as ServerResponse, url: new URL("/api/fleet-control/command", "http://127.0.0.1"),
      path: "/api/fleet-control/command", method: "POST",
      auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth, readBody: (async () => ({ text: "/fleet" })) as RouteContext["readBody"],
      json: ((_res: ServerResponse, status: number, value: unknown) => { sentBody.status = status; sentBody.body = value; }) as RouteContext["json"],
    });
    expect(out).not.toBe(PASS);
    expect(sentBody.status).toBe(400);
  });

  it("applies a pending change by id, and 404s otherwise", async () => {
    let wired = false;
    const { call } = setup(() => wired);
    const result = await call("POST", "/api/fleet-control/command", { text: "/model Atlas model-b" });
    const change = (result.body as { change: { id: string; status: string } }).change;
    expect(change.status).toBe("pending");
    expect((await call("POST", "/api/fleet-control/nope/apply")).status).toBe(404);
    wired = true;
    const applied = await call("POST", `/api/fleet-control/${change.id}/apply`);
    expect(applied.status).toBe(200);
    expect((applied.body as { change: { status: string } }).change.status).toBe("applied");
  });

  it("passes unknown paths", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/fleet-control/nope")).out).toBe(PASS);
  });
});
