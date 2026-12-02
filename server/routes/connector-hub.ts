// Settings → AI & models → Connector Hub: status, endpoint, the runtime token and the on/off switch. The token is
// saved in the Vault and the hub entry keeps only its `vault:<id>` pointer; no answer here ever carries the token
// value. The connector's admin token never enters SanRemes: connections and tokens are minted in the connector's own
// console. Per-bot tokens are Phase 2: this is one shared token for every bot.
import type { ServerResponse } from "node:http";
import type { AppConfig } from "../config.ts";
import type { json as sendJson } from "../harness/http.ts";
import {
  CONNECTOR_HUB_MESSAGES,
  CONNECTOR_HUB_SERVER_NAME,
  ConnectorHubError,
  connectorHubEndpoint,
  connectorHubEndpointError,
  connectorHubServerEntry,
  connectorHubTokenId,
  testConnectorHub,
  type ConnectorHubAvailability,
} from "../connector-hub.ts";
import type { McpConfig, McpConfigResult } from "../host/mcp-config.ts";
import { parseStoredMcpServer } from "../mcp-registry.ts";
import type { McpKeys } from "../vault/mcp-keys.ts";
import type { VaultStore } from "../vault-store.ts";
import { userErrorFields } from "../user-errors.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface ConnectorHubStatus {
  available: boolean;
  version?: string;
  enabled: boolean;
  endpoint: string;
  tokenConfigured: boolean;
}

export interface ConnectorHubRouteDeps {
  cfg: () => Pick<AppConfig, "connectorHub" | "mcpServers">;
  availability: ConnectorHubAvailability;
  fetchImpl?: typeof fetch;
  /** Persists the endpoint and refreshes the live config. */
  saveEndpoint: (endpoint: string) => void;
  vault: Pick<VaultStore, "saveSecret" | "removeSecret">;
  keys: Pick<McpKeys, "grant" | "resolve" | "forgetServer">;
  servers: Pick<McpConfig, "add" | "replace" | "remove" | "setEnabled">;
}

const TOKEN_MAX_CHARS = 4_096;

function isJson(req: { headers: Record<string, string | string[] | undefined> }): boolean {
  return String(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json");
}

export function createConnectorHubRoutes(deps: ConnectorHubRouteDeps): RouteHandler {
  const status = (): ConnectorHubStatus => {
    const config = deps.cfg();
    const entry = config.mcpServers?.[CONNECTOR_HUB_SERVER_NAME];
    const parsed = entry && typeof entry === "object" ? entry as { enabled?: unknown } : undefined;
    return {
      available: deps.availability.available(),
      ...(deps.availability.version() ? { version: deps.availability.version() } : {}),
      enabled: parsed?.enabled === true,
      endpoint: connectorHubEndpoint(config.connectorHub?.endpoint),
      tokenConfigured: connectorHubTokenId(entry) !== undefined,
    };
  };
  const answer = (res: ServerResponse, send: typeof sendJson, result: McpConfigResult) =>
    "body" in result
      ? send(res, result.status, result.body)
      : send(res, result.status, { error: result.error, ...userErrorFields(result), ...(result.code ? { code: result.code } : {}) });

  return async ({ req, res, path, method, json, readBody }) => {
    if (!path.startsWith("/api/connector-hub")) return PASS;
    if (method === "GET" && path === "/api/connector-hub/status") {
      return json(res, 200, status());
    }
    if (method === "POST" && path === "/api/connector-hub/test") {
      const current = status();
      let token: string | undefined;
      const entry = deps.cfg().mcpServers?.[CONNECTOR_HUB_SERVER_NAME];
      const parsed = entry === undefined ? undefined : parseStoredMcpServer(CONNECTOR_HUB_SERVER_NAME, entry);
      if (parsed?.ok) {
        const resolved = deps.keys.resolve(CONNECTOR_HUB_SERVER_NAME, parsed.server);
        if (!resolved.ok) return json(res, 409, { error: resolved.why });
        const authorization = (resolved.server as { headers?: Record<string, unknown> }).headers?.authorization;
        if (typeof authorization === "string" && authorization.startsWith("Bearer ")) token = authorization.slice("Bearer ".length);
      }
      try {
        const tested = await testConnectorHub(current.endpoint, token, deps.fetchImpl);
        return json(res, 200, { ok: true, ...tested });
      } catch (error) {
        if (!(error instanceof ConnectorHubError)) throw error;
        return json(res, 200, { ok: false, code: error.code, error: error.message });
      }
    }
    if (method === "PATCH" && path === "/api/connector-hub") {
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req, 20_480);
      if (!body || typeof body !== "object" || Array.isArray(body)) return json(res, 400, { error: "send the change as a JSON object" });
      const { endpoint, enabled } = body as { endpoint?: unknown; enabled?: unknown };
      if (endpoint !== undefined) {
        if (typeof endpoint !== "string") return json(res, 400, { error: "The endpoint must be an address." });
        const error = connectorHubEndpointError(endpoint.trim());
        if (error) return json(res, 400, { error });
        deps.saveEndpoint(endpoint.trim());
        const entry = deps.cfg().mcpServers?.[CONNECTOR_HUB_SERVER_NAME];
        const tokenId = connectorHubTokenId(entry);
        if (entry && typeof entry === "object" && tokenId) {
          const existing = entry as { enabled?: unknown };
          const replaced = deps.servers.replace(CONNECTOR_HUB_SERVER_NAME, {
            ...connectorHubServerEntry(endpoint.trim(), tokenId),
            enabled: existing.enabled === true,
          });
          if (!("body" in replaced)) return answer(res, json, replaced);
        }
      }
      if (enabled !== undefined) {
        if (typeof enabled !== "boolean") return json(res, 400, { error: "Enabled must be true or false." });
        if (enabled && connectorHubTokenId(deps.cfg().mcpServers?.[CONNECTOR_HUB_SERVER_NAME]) === undefined) {
          return json(res, 400, { error: CONNECTOR_HUB_MESSAGES.noToken });
        }
        const changed = deps.servers.setEnabled(CONNECTOR_HUB_SERVER_NAME, enabled);
        if (!("body" in changed)) return answer(res, json, changed);
      }
      return json(res, 200, status());
    }
    if (method === "POST" && path === "/api/connector-hub/token") {
      if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
      const body = await readBody(req, 20_480);
      const token = body && typeof body === "object" && !Array.isArray(body) && typeof (body as { token?: unknown }).token === "string"
        ? ((body as { token: string }).token.trim())
        : "";
      if (!token || token.length > TOKEN_MAX_CHARS) return json(res, 400, { error: "Paste the runtime token from the connector console." });
      const saved = deps.vault.saveSecret({ name: "Connector Hub token", value: token, source: "settings", bots: "all" });
      deps.keys.grant(CONNECTOR_HUB_SERVER_NAME, [saved.id]);
      const current = status();
      const entry = deps.cfg().mcpServers?.[CONNECTOR_HUB_SERVER_NAME];
      const existing = entry && typeof entry === "object" ? entry as { enabled?: unknown } : undefined;
      const next = { ...connectorHubServerEntry(current.endpoint, saved.id), enabled: existing?.enabled === true };
      const written = existing ? deps.servers.replace(CONNECTOR_HUB_SERVER_NAME, next) : deps.servers.add(CONNECTOR_HUB_SERVER_NAME, next, [saved.id]);
      if (!("body" in written)) return answer(res, json, written);
      return json(res, 200, status());
    }
    if (method === "DELETE" && path === "/api/connector-hub/token") {
      const entry = deps.cfg().mcpServers?.[CONNECTOR_HUB_SERVER_NAME];
      const tokenId = connectorHubTokenId(entry);
      if (!tokenId) return json(res, 404, { error: "No Connector Hub token is saved." });
      deps.vault.removeSecret(tokenId);
      deps.keys.forgetServer(CONNECTOR_HUB_SERVER_NAME);
      const removed = deps.servers.remove(CONNECTOR_HUB_SERVER_NAME);
      if (!("body" in removed)) return answer(res, json, removed);
      return json(res, 200, status());
    }
    return PASS;
  };
}
