import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it, vi } from "vitest";

import type { AppConfig } from "../config.ts";
import { createConnectorRoutes, type ConnectorRoutesDeps } from "./connectors.ts";
import { PASS, type RouteContext } from "./table.ts";

function setup(overrides: Partial<ConnectorRoutesDeps["composio"]> = {}, refusal?: string) {
  const composio = {
    connectorAvailability: vi.fn(() => "configured" as const),
    listConnectorTools: vi.fn(async () => ({ gmail: [{ name: "GMAIL_SEND", description: "Send" }] })),
    connectionStatus: vi.fn(async () => ({ gmail: { connected: true, accounts: [] } })),
    CURATED_SLUGS: ["gmail"] as "gmail"[],
    authorizeService: vi.fn(async () => ({ url: "https://example.invalid/auth" })),
    removeAccount: vi.fn(async () => ({ removed: 1 })),
    removeService: vi.fn(async () => ({ removed: 1 })),
    ...overrides,
  };
  const noteConnection = vi.fn();
  const connectionAdded = vi.fn();
  const connectionRemoved = vi.fn();
  const settleServices = vi.fn();
  const route = createConnectorRoutes({
    cfg: () => ({}) as AppConfig,
    composio,
    toolListing: () => ({ email: [{ name: "EMAIL_SEND", description: "Send email" }] }),
    appRefusal: () => refusal,
    noteConnection,
    connectionAdded,
    connectionRemoved,
    settleServices,
  });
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
  return { composio, noteConnection, connectionAdded, connectionRemoved, settleServices, call };
}

describe("the Apps page's connector routes", () => {
  it("answers the tools inventory with native tools merged in", async () => {
    const { composio, call } = setup();
    const { answer } = await call("GET", "/api/connectors/tools");
    expect(answer![1]).toBe(200);
    expect(answer![2]).toEqual({
      configured: true,
      services: { gmail: [{ name: "GMAIL_SEND", description: "Send" }], email: [{ name: "EMAIL_SEND", description: "Send email" }] },
    });
    expect(composio.listConnectorTools).toHaveBeenCalled();
  });

  it("answers native tools only when connected apps are not configured", async () => {
    const { call } = setup({ connectorAvailability: () => "unconfigured" as const });
    const { answer } = await call("GET", "/api/connectors/tools");
    expect(answer![1]).toBe(200);
    expect(answer![2]).toEqual({ configured: true, services: { email: expect.any(Array) } });
  });

  it("answers a failed tool list as a 502", async () => {
    const { call } = setup({ listConnectorTools: async () => { throw new Error("broker down"); } });
    const { answer } = await call("GET", "/api/connectors/tools");
    expect(answer![1]).toBe(502);
    expect(answer![2]).toEqual({ configured: true, services: {}, error: "broker down" });
  });

  it("answers the connection status, settling open cards for the asked services", async () => {
    const { composio, settleServices, call } = setup();
    const { answer } = await call("GET", "/api/connectors?services=gmail");
    expect(answer![1]).toBe(200);
    expect(answer![2]).toEqual({ configured: true, services: { gmail: expect.objectContaining({ connected: true }) } });
    expect(composio.connectionStatus).toHaveBeenCalledWith({}, ["gmail"]);
    expect(settleServices).toHaveBeenCalled();
  });

  it("reads nothing when connected apps are unreadable", async () => {
    const { composio, call } = setup({ connectorAvailability: () => "unreadable" as const });
    const { answer } = await call("GET", "/api/connectors");
    expect(answer![1]).toBe(200);
    expect(answer![2]).toEqual({ configured: false, credentialStore: "unavailable", services: {} });
    expect(composio.connectionStatus).not.toHaveBeenCalled();
  });

  it("authorizes a service and notes the new connection", async () => {
    const { composio, noteConnection, connectionAdded, call } = setup();
    const { answer } = await call("POST", "/api/connectors/gmail/authorize", { alias: "work" });
    expect(answer![1]).toBe(200);
    expect(answer![2]).toEqual({ url: "https://example.invalid/auth" });
    expect(composio.authorizeService).toHaveBeenCalledWith({}, "gmail", "work");
    expect(noteConnection).toHaveBeenCalledWith("added");
    expect(connectionAdded).toHaveBeenCalledWith("gmail", null);
  });

  it("refuses an authorize the managed policy blocks", async () => {
    const { composio, call } = setup({}, "Not allowed here.");
    const { answer } = await call("POST", "/api/connectors/gmail/authorize", {});
    expect(answer![1]).toBe(403);
    expect(answer![2]).toEqual({ error: "Not allowed here.", code: "managed_policy" });
    expect(composio.authorizeService).not.toHaveBeenCalled();
  });

  it("removes one account and then a whole service", async () => {
    const { composio, noteConnection, connectionRemoved, call } = setup();
    expect((await call("DELETE", "/api/connectors/gmail/accounts/acc1")).answer![1]).toBe(200);
    expect(composio.removeAccount).toHaveBeenCalledWith({}, "gmail", "acc1");
    expect((await call("DELETE", "/api/connectors/gmail")).answer![1]).toBe(200);
    expect(composio.removeService).toHaveBeenCalledWith({}, "gmail");
    expect(noteConnection).toHaveBeenCalledWith("removed");
    expect(connectionRemoved).toHaveBeenCalledWith("gmail");
  });

  it("leaves every other connector path to its own handler", async () => {
    const { call } = setup();
    for (const [method, path] of [["GET", "/api/connectors/catalog"], ["GET", "/api/connectors/connected"], ["GET", "/api/connectors/gmail/tools"], ["POST", "/api/connectors"]] as const) {
      expect((await call(method, path)).out).toBe(PASS);
    }
  });
});
