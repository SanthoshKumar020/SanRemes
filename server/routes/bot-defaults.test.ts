import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it, vi } from "vitest";

import type { AppConfig } from "../config.ts";
import { createBotDefaultsRoutes, type BotDefaultsRouteDeps } from "./bot-defaults.ts";
import { PASS, type RouteContext } from "./table.ts";

function setup() {
  const registry = { describe: vi.fn(async () => []) };
  const defaultSelection = vi.fn(async () => ({ instanceId: "e1", model: "m1" }));
  const notifyConfigChanged = vi.fn();
  const deps: BotDefaultsRouteDeps = {
    config: () => ({}) as AppConfig,
    hostedModels: false,
    registry: registry as unknown as BotDefaultsRouteDeps["registry"],
    botNames: () => ["Ada", "Bo"],
    notifyConfigChanged,
    defaultSelection: defaultSelection as unknown as BotDefaultsRouteDeps["defaultSelection"],
    selectableInstances: (instances) => [...instances],
    selectionContext: {},
  };
  const route = createBotDefaultsRoutes(deps);
  const call = async (method: string, rawPath: string, body?: unknown) => {
    const json = vi.fn();
    const readBody = vi.fn(async () => body);
    const url = new URL(rawPath, "http://localhost");
    const out = await route({
      req: {} as IncomingMessage, res: {} as ServerResponse,
      url, path: url.pathname, method, auth: { kind: "loopback", scopes: ["admin", "client"] },
      json, readBody,
    } as unknown as RouteContext);
    return { out, answer: json.mock.calls[0] as [unknown, number, Record<string, unknown>] | undefined };
  };
  return { registry, defaultSelection, notifyConfigChanged, call };
}

describe("the New bot defaults routes", () => {
  it("answers the defaults with the suggested model and a name", async () => {
    const { defaultSelection, call } = setup();
    const { answer } = await call("GET", "/api/bot-defaults");
    expect(answer![1]).toBe(200);
    expect(answer![2].modelSelection).toEqual({ instanceId: "e1", model: "m1" });
    expect(typeof answer![2].suggestedName).toBe("string");
    expect(answer![2].defaults).toEqual(expect.objectContaining({ profile: expect.any(Object) }));
    expect(defaultSelection).toHaveBeenCalled();
  });

  it("answers null for the checker offer when no other provider is ready", async () => {
    const { call } = await setup();
    const { answer } = await call("GET", "/api/bot-defaults?checker=1");
    expect(answer![1]).toBe(200);
    expect(answer![2].checkerModelSelection).toBeNull();
  });

  it("rejects a preview without a source", async () => {
    const { call } = setup();
    const { answer } = await call("POST", "/api/bot-defaults/skills/preview", {});
    expect(answer![1]).toBe(400);
  });

  it("refuses a preview source that names no skill", async () => {
    const { call } = setup();
    const { answer } = await call("POST", "/api/bot-defaults/skills/preview", { source: "x" });
    expect(answer![1]).toBe(422);
  });

  it("leaves every other bot-defaults path to its own handler", async () => {
    const { call } = setup();
    expect((await call("POST", "/api/bot-defaults")).out).toBe(PASS);
    expect((await call("GET", "/api/bot-defaults/extra")).out).toBe(PASS);
  });
});
