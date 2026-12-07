import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { CONNECTOR_HUB_DEFAULT_ENDPOINT, CONNECTOR_HUB_SERVER_NAME } from "../connector-hub.ts";
import { json, readBody } from "../harness/http.ts";
import type { McpConfigResult } from "../host/mcp-config.ts";
import type { StoredMcpServer } from "../mcp-registry.ts";
import type { RequestAuth } from "../request-auth.ts";
import { dispatchRoutes } from "./table.ts";
import { createConnectorHubRoutes } from "./connector-hub.ts";
import { createMcpKeys } from "../vault/mcp-keys.ts";
import { VaultStore } from "../vault-store.ts";

const TOKEN = "hub-test-token";
const servers: Server[] = [];
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((done) => server.close(done))));
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function respondJson(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => (name.toLowerCase() === "content-type" ? "application/json" : null) },
    text: async () => JSON.stringify(body),
    json: async () => body,
  } as unknown as Response;
}

async function serve(options: { down?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "sanremes-hub-routes-"));
  dirs.push(dir);
  const store = new VaultStore({ dataDir: dir });
  const keys = createMcpKeys({ store, linked: { fresh: async () => {}, byId: () => null } });
  const cfg: { connectorHub: { endpoint?: string }; mcpServers: Record<string, unknown> } = { connectorHub: {}, mcpServers: {} };
  const savedEndpoints: string[] = [];
  const fetchImpl = (async (url: string, init?: RequestInit) => {
    if (options.down) throw new Error("ECONNREFUSED");
    if (url.endsWith("/health")) return respondJson({ status: "healthy", service: "ConnectorHub", version: "1.0.0" });
    if (url.endsWith("/mcp/tools")) return respondJson({ tools: [{ name: "list_apps" }, { name: "execute_action" }] });
    if (url.endsWith("/mcp")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
      if (body.method === "initialize") return respondJson({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-11-25", capabilities: {}, serverInfo: { name: "connector-hub", version: "1.0.0" } } });
      return respondJson({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify({ apps: [{ name: "github" }] }) }] } });
    }
    return respondJson({}, 404);
  }) as unknown as typeof fetch;
  const ok = (status: number): McpConfigResult => ({ status, body: { servers: cfg.mcpServers } });
  const serversApi = {
    add: (name: string, server: StoredMcpServer, keyIds?: readonly string[]) => {
      if (Object.hasOwn(cfg.mcpServers, name)) return { status: 409, error: "An MCP server with that name already exists." } as McpConfigResult;
      if (keyIds) keys.grant(name, keyIds);
      cfg.mcpServers[name] = server;
      return ok(201);
    },
    replace: (name: string, server: StoredMcpServer, keyIds?: readonly string[]) => {
      if (!Object.hasOwn(cfg.mcpServers, name)) return { status: 404, error: "not found" } as McpConfigResult;
      if (keyIds) keys.grant(name, keyIds);
      cfg.mcpServers[name] = server;
      return ok(200);
    },
    remove: (name: string) => {
      if (!Object.hasOwn(cfg.mcpServers, name)) return { status: 404, error: "not found" } as McpConfigResult;
      delete cfg.mcpServers[name];
      return ok(200);
    },
    setEnabled: (name: string, enabled: boolean) => {
      const entry = cfg.mcpServers[name];
      if (!entry || typeof entry !== "object") return { status: 404, error: "not found" } as McpConfigResult;
      cfg.mcpServers[name] = { ...(entry as Record<string, unknown>), enabled };
      return ok(200);
    },
  };
  const routes = [createConnectorHubRoutes({
    cfg: () => cfg,
    availability: { available: () => !options.down, version: () => (options.down ? undefined : "1.0.0") },
    fetchImpl,
    saveEndpoint: (endpoint) => {
      cfg.connectorHub.endpoint = endpoint;
      savedEndpoints.push(endpoint);
    },
    vault: store,
    keys,
    servers: serversApi,
  })];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const auth = { kind: "loopback", scopes: ["admin"] } as unknown as RequestAuth;
    if (!await dispatchRoutes(routes, { req, res, url, path: url.pathname, method: req.method ?? "GET", auth, json, readBody })) json(res, 404, {});
  });
  servers.push(server);
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(base + path, { method, headers: { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: JSON.parse(await response.text()) as Record<string, unknown> };
  };
  return { cfg, store, call, savedEndpoints };
}

describe("connector hub routes", () => {
  it("reports not enabled and no token before anything is saved", async () => {
    const { call } = await serve();
    expect(await call("GET", "/api/connector-hub/status")).toEqual({
      status: 200,
      body: { available: true, version: "1.0.0", enabled: false, endpoint: CONNECTOR_HUB_DEFAULT_ENDPOINT, tokenConfigured: false },
    });
  });

  it("saves a token to the Vault and stores only a pointer in the entry, never the value", async () => {
    const { call, cfg, store } = await serve();
    const saved = await call("POST", "/api/connector-hub/token", { token: TOKEN });
    expect(saved.status).toBe(200);
    expect(JSON.stringify(saved.body)).not.toContain(TOKEN);
    expect(saved.body).toMatchObject({ enabled: false, tokenConfigured: true });
    const entry = cfg.mcpServers[CONNECTOR_HUB_SERVER_NAME] as { headers: { authorization: string } };
    expect(entry.headers.authorization).toMatch(/^Bearer vault:[0-9a-f-]{36}$/);
    const id = entry.headers.authorization.slice("Bearer vault:".length);
    expect(store.secret(id)?.value).toBe(TOKEN);
    expect(JSON.stringify(cfg)).not.toContain(TOKEN);
  });

  it("refuses to enable the hub with no token saved", async () => {
    const { call } = await serve();
    const enabled = await call("PATCH", "/api/connector-hub", { enabled: true });
    expect(enabled.status).toBe(400);
    expect(enabled.body.error).toMatch(/token first/);
  });

  it("enables the hub once a token is saved, and tests the connection", async () => {
    const { call } = await serve();
    await call("POST", "/api/connector-hub/token", { token: TOKEN });
    expect(await call("PATCH", "/api/connector-hub", { enabled: true })).toMatchObject({ status: 200, body: { enabled: true, tokenConfigured: true } });
    expect(await call("POST", "/api/connector-hub/test")).toEqual({
      status: 200,
      body: { ok: true, installed: true, version: "1.0.0", tokenConfigured: true, tools: 2, apps: ["github"] },
    });
  });

  it("reads a down connector as not installed on test, with no crash", async () => {
    const { call } = await serve({ down: true });
    expect(await call("POST", "/api/connector-hub/test")).toEqual({
      status: 200,
      body: { ok: false, code: "not_installed", error: expect.stringContaining("isn't running") },
    });
    expect(await call("GET", "/api/connector-hub/status")).toMatchObject({ status: 200, body: { available: false } });
  });

  it("refuses a non-loopback endpoint and moves the entry's URL on a loopback one", async () => {
    const { call, cfg } = await serve();
    expect(await call("PATCH", "/api/connector-hub", { endpoint: "https://connector.example.com/mcp" })).toMatchObject({ status: 400 });
    await call("POST", "/api/connector-hub/token", { token: TOKEN });
    expect(await call("PATCH", "/api/connector-hub", { endpoint: "http://127.0.0.1:9000/mcp" })).toMatchObject({ status: 200, body: { endpoint: "http://127.0.0.1:9000/mcp" } });
    expect((cfg.mcpServers[CONNECTOR_HUB_SERVER_NAME] as { url: string }).url).toBe("http://127.0.0.1:9000/mcp");
  });

  it("disconnect removes the secret and the entry, and the hub goes dark", async () => {
    const { call, cfg, store } = await serve();
    await call("POST", "/api/connector-hub/token", { token: TOKEN });
    await call("PATCH", "/api/connector-hub", { enabled: true });
    const entry = cfg.mcpServers[CONNECTOR_HUB_SERVER_NAME] as { headers: { authorization: string } };
    const id = entry.headers.authorization.slice("Bearer vault:".length);
    expect(await call("DELETE", "/api/connector-hub/token")).toMatchObject({ status: 200, body: { enabled: false, tokenConfigured: false } });
    expect(cfg.mcpServers[CONNECTOR_HUB_SERVER_NAME]).toBeUndefined();
    expect(store.secret(id)).toBeNull();
  });
});
