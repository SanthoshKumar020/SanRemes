// Connector Hub (Anil-matcha/open-agent-connector, Apache-2.0): the person's own installed connector gives bots one
// MCP entry to 268 providers. SanRemes never embeds the connector, never installs it and never starts it: it talks to
// the one on this computer, and says plainly when it is not there. The connector's admin token never enters SanRemes;
// SanRemes holds one scoped runtime token in the Vault, as a `vault:<id>` header pointer resolved at call time.
import { parseToolScope, type ToolScope } from "../shared/tool-scope.ts";
import { isVaultItemId } from "./vault/mcp-keys.ts";

export const CONNECTOR_HUB_REPO = "https://github.com/Anil-matcha/open-agent-connector";
export const CONNECTOR_HUB_INSTALL_DOC = "https://github.com/Anil-matcha/open-agent-connector#readme";
export const CONNECTOR_HUB_SERVER_NAME = "connector-hub";
export const CONNECTOR_HUB_DEFAULT_ENDPOINT = "http://127.0.0.1:8000/mcp";

/** The discovery/execution meta-tools: the only hub tools a bot is shown by default. The connector also exposes every
 * provider action as a direct MCP tool (8,546 in the live smoke test, one unpaginated 14.9 MB list); a bot is never
 * handed that raw list. */
export const CONNECTOR_HUB_META_TOOLS = ["list_apps", "list_connections", "search_actions", "get_action_guide", "execute_action"] as const;

/** The hub's gate scope: the five meta-tools, nothing else. A bot whose own tool selection already names hub tools
 * keeps its choice; anything else gets this default merged in. */
export const CONNECTOR_HUB_TOOL_SCOPE: ToolScope = {
  allow: CONNECTOR_HUB_META_TOOLS.map((tool) => `mcp:${CONNECTOR_HUB_SERVER_NAME}:${tool}`),
};

export type ConnectorHubErrorCode = "not_installed" | "unauthorized" | "unavailable" | "bad_endpoint";

export class ConnectorHubError extends Error {
  readonly code: ConnectorHubErrorCode;
  constructor(code: ConnectorHubErrorCode, message: string) {
    super(message);
    this.name = "ConnectorHubError";
    this.code = code;
  }
}

/** Every sentence a bot or the Settings page can be shown about the Connector Hub. */
export const CONNECTOR_HUB_MESSAGES = {
  notInstalled: `The Connector Hub isn't running on this computer. Install it from ${CONNECTOR_HUB_REPO} and start it, then try again. SanRemes never installs it for you.`,
  unauthorized: "The Connector Hub refused the saved token. It may have been revoked or expired: mint a new runtime token in the connector console and save it again in Settings → AI & models → Connector Hub.",
  unavailable: "The Connector Hub didn't answer. Check that it is still running, then try again.",
  noToken: "Save the Connector Hub token first: mint a scoped runtime token in the connector console, then paste it in Settings → AI & models → Connector Hub.",
  noGrant: "The saved token doesn't allow that action. Widen the token's grants in the connector console.",
} as const;

/** The endpoint to use: the configured one when it parses as an http(s) URL, else the loopback default. */
export function connectorHubEndpoint(configured?: string | null): string {
  const value = configured?.trim() ?? "";
  if (!value) return CONNECTOR_HUB_DEFAULT_ENDPOINT;
  try {
    const url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return url.toString().replace(/\/$/, "");
  } catch {}
  return CONNECTOR_HUB_DEFAULT_ENDPOINT;
}

/** Why an endpoint cannot be saved, or null when it can. The token travels over loopback only, so the endpoint must be
 * one too: a connector on another machine would carry the token across the network. */
export function connectorHubEndpointError(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "Enter the Connector Hub address, like http://127.0.0.1:8000/mcp.";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "The Connector Hub address must start with http:// or https://.";
  if (url.username || url.password) return "Put the token in the token field, not in the address.";
  const host = url.hostname.toLowerCase();
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1" && host !== "[::1]") {
    return "The Connector Hub must run on this computer: use a loopback address (127.0.0.1 or localhost).";
  }
  return null;
}

/** `GET /health` lives on the connector's origin, not under the `/mcp` path. */
export function connectorHubHealthUrl(endpoint: string): string {
  return `${new URL(connectorHubEndpoint(endpoint)).origin}/health`;
}

/** The one shared hub entry, as it is stored in `mcpServers`: a remote MCP server whose authorization header is a
 * Vault pointer, so the token value never sits in config.json and listings show the header name only. */
export function connectorHubServerEntry(endpoint: string, tokenVaultId: string): {
  type: "http";
  url: string;
  headers: { authorization: string };
  enabled: boolean;
} {
  return {
    type: "http",
    url: connectorHubEndpoint(endpoint),
    headers: { authorization: `Bearer vault:${tokenVaultId}` },
    enabled: false,
  };
}

/** The Vault id the hub entry's authorization header points at, or undefined when it holds no pointer. */
export function connectorHubTokenId(server: unknown): string | undefined {
  if (!server || typeof server !== "object") return undefined;
  const headers = (server as { headers?: unknown }).headers;
  if (!headers || typeof headers !== "object") return undefined;
  const authorization = (headers as Record<string, unknown>).authorization;
  if (typeof authorization !== "string") return undefined;
  const match = /^Bearer vault:([0-9a-f-]{36}|linked-[0-9a-f]{32})$/.exec(authorization.trim());
  return match?.[1] && isVaultItemId(match[1]) ? match[1] : undefined;
}

export function isConnectorHubServer(name: string): boolean {
  return name === CONNECTOR_HUB_SERVER_NAME;
}

const mentionsHub = (selectors: readonly string[] | undefined): boolean =>
  selectors?.some((selector) => selector === `mcp:${CONNECTOR_HUB_SERVER_NAME}:*` || selector.startsWith(`mcp:${CONNECTOR_HUB_SERVER_NAME}:`)) ?? false;

/** The tool scope a hub gate or directory mounts with: the person's own selection when it already names hub tools,
 * else that selection with the meta-tools default added. A bot that selected nothing gets the meta-tools alone. */
export function connectorHubGateScope(scope: ToolScope | undefined): ToolScope {
  const parsed = parseToolScope(scope);
  if (!parsed.ok) throw new Error(parsed.error);
  const current = parsed.scope;
  if (mentionsHub(current?.allow) || mentionsHub(current?.deny)) return current ?? { ...CONNECTOR_HUB_TOOL_SCOPE };
  return { ...current, allow: [...(current?.allow ?? []), ...CONNECTOR_HUB_TOOL_SCOPE.allow!] };
}

export interface ConnectorHubHealth {
  installed: boolean;
  version?: string;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** `GET /health` is public. Anything other than a healthy answer reads as not installed, never as a broken feature. */
export async function probeConnectorHub(endpoint: string, fetchImpl: FetchFn = fetch): Promise<ConnectorHubHealth> {
  let response: Response;
  try {
    response = await fetchImpl(connectorHubHealthUrl(endpoint), { method: "GET", signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new ConnectorHubError("not_installed", CONNECTOR_HUB_MESSAGES.notInstalled);
  }
  if (!response.ok) throw new ConnectorHubError("not_installed", CONNECTOR_HUB_MESSAGES.notInstalled);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ConnectorHubError("not_installed", CONNECTOR_HUB_MESSAGES.notInstalled);
  }
  if (!body || typeof body !== "object" || (body as { status?: unknown }).status !== "healthy") {
    throw new ConnectorHubError("not_installed", CONNECTOR_HUB_MESSAGES.notInstalled);
  }
  const version = (body as { version?: unknown }).version;
  return { installed: true, ...(typeof version === "string" && version ? { version } : {}) };
}

function statusOf(response: Response): number | undefined {
  return response.status;
}

/** One JSON-RPC call over `POST /mcp`, answering JSON or an SSE stream. A 401 is the token revoked or expired. */
async function mcpCall(endpoint: string, token: string, method: string, params: Record<string, unknown>, fetchImpl: FetchFn): Promise<unknown> {
  const url = connectorHubEndpoint(endpoint);
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    authorization: `Bearer ${token}`,
    "mcp-protocol-version": "2025-11-25",
  };
  const call = async (body: Record<string, unknown>, sessionId?: string): Promise<{ result?: unknown; error?: { message?: string }; session?: string | null }> => {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: sessionId ? { ...headers, "mcp-session-id": sessionId } : headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...body }),
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 401) throw new ConnectorHubError("unauthorized", CONNECTOR_HUB_MESSAGES.unauthorized);
    if (!response.ok) throw new ConnectorHubError("unavailable", `${CONNECTOR_HUB_MESSAGES.unavailable} (HTTP ${statusOf(response)}).`);
    const text = await response.text();
    const contentType = response.headers.get("content-type") ?? "";
    let parsed: unknown;
    if (contentType.includes("text/event-stream")) {
      const data = text.split("\n").map((line) => line.startsWith("data:") ? line.slice(5).trim() : "").filter(Boolean).pop();
      if (!data) throw new ConnectorHubError("unavailable", CONNECTOR_HUB_MESSAGES.unavailable);
      parsed = JSON.parse(data);
    } else {
      parsed = JSON.parse(text || "{}");
    }
    if (!parsed || typeof parsed !== "object") throw new ConnectorHubError("unavailable", CONNECTOR_HUB_MESSAGES.unavailable);
    const record = parsed as { result?: unknown; error?: { message?: string } };
    return { ...record, session: response.headers.get("mcp-session-id") };
  };
  const init = await call({ method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "sanremes", version: "1.0.0" } } });
  if (init.error) throw new ConnectorHubError("unavailable", init.error.message ?? CONNECTOR_HUB_MESSAGES.unavailable);
  const called = await call({ method, params }, init.session ?? undefined);
  if (called.error) throw new ConnectorHubError("unavailable", called.error.message ?? CONNECTOR_HUB_MESSAGES.unavailable);
  return called.result;
}

function appName(app: unknown): string | undefined {
  if (typeof app === "string") return app;
  if (!app || typeof app !== "object") return undefined;
  const record = app as { name?: unknown; service?: unknown };
  if (typeof record.name === "string") return record.name;
  if (typeof record.service === "string") return record.service;
  return undefined;
}

function appNames(result: unknown): string[] {
  if (!result || typeof result !== "object") return [];
  const record = result as { structuredContent?: unknown; content?: unknown };
  const structured = record.structuredContent as { apps?: unknown } | undefined;
  if (Array.isArray(structured?.apps)) {
    return structured.apps.flatMap((app) => { const name = appName(app); return name ? [name] : []; });
  }
  const content = Array.isArray(record.content) ? record.content : [];
  for (const block of content) {
    if (!block || typeof block !== "object" || (block as { type?: unknown }).type !== "text" || typeof (block as { text?: unknown }).text !== "string") continue;
    const text = (block as { text: string }).text;
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.flatMap((app) => { const name = appName(app); return name ? [name] : []; });
      if (parsed && typeof parsed === "object" && Array.isArray((parsed as { apps?: unknown }).apps)) {
        return ((parsed as { apps: unknown[] }).apps).flatMap((app) => { const name = appName(app); return name ? [name] : []; });
      }
    } catch {
      // The connector returns the app list as a Python-style dict string, not JSON.
      const services = [...text.matchAll(/['"]service['"]\s*:\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
      if (services.length > 0) return services;
    }
  }
  return [];
}

/** The apps the stored token reaches, through the `list_apps` meta-tool. */
export async function listConnectorHubApps(endpoint: string, token: string, fetchImpl: FetchFn = fetch): Promise<string[]> {
  const result = await mcpCall(endpoint, token, "tools/call", { name: "list_apps", arguments: {} }, fetchImpl);
  return appNames(result);
}

/** How many tools the stored token reaches (`GET /mcp/tools` answers scoped to the token). */
export async function countConnectorHubTools(endpoint: string, token: string, fetchImpl: FetchFn = fetch): Promise<number> {
  const response = await fetchImpl(`${new URL(connectorHubEndpoint(endpoint)).origin}/mcp/tools`, {
    method: "GET",
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 401) throw new ConnectorHubError("unauthorized", CONNECTOR_HUB_MESSAGES.unauthorized);
  if (!response.ok) throw new ConnectorHubError("unavailable", `${CONNECTOR_HUB_MESSAGES.unavailable} (HTTP ${statusOf(response)}).`);
  const body: unknown = await response.json().catch(() => undefined);
  const tools = body && typeof body === "object" && Array.isArray((body as { tools?: unknown }).tools) ? (body as { tools: unknown[] }).tools : undefined;
  if (!tools) throw new ConnectorHubError("unavailable", CONNECTOR_HUB_MESSAGES.unavailable);
  return tools.length;
}

export interface ConnectorHubTest {
  installed: boolean;
  version?: string;
  tokenConfigured: boolean;
  /** Tools the token reaches; absent when no token is saved yet. */
  tools?: number;
  /** Apps the token reaches; null when the connector did not answer `list_apps`. */
  apps: string[] | null;
}

/** Test connection: the health probe, then — with a token — the token-scoped tool count and the app list. */
export async function testConnectorHub(endpoint: string, token: string | undefined, fetchImpl: FetchFn = fetch): Promise<ConnectorHubTest> {
  const health = await probeConnectorHub(endpoint, fetchImpl);
  if (!token) return { ...health, tokenConfigured: false, apps: null };
  const tools = await countConnectorHubTools(endpoint, token, fetchImpl);
  let apps: string[] | null = null;
  try {
    apps = await listConnectorHubApps(endpoint, token, fetchImpl);
  } catch {
    apps = null;
  }
  return { ...health, tokenConfigured: true, tools, apps };
}

/** Availability of the connector on this computer, kept between turns so a conversation's tool list holds still: asked
 * once, asked again an hour after it was off. Until the probe has said, it counts as on: a bot then offered it and
 * refused is told what to do. */
export function createConnectorHubAvailability(deps: {
  endpoint: () => string;
  fetchImpl?: FetchFn;
  now?: () => number;
  recheckOffMs?: number;
} = { endpoint: () => CONNECTOR_HUB_DEFAULT_ENDPOINT }) {
  const now = deps.now ?? Date.now;
  const recheckOffMs = deps.recheckOffMs ?? 60 * 60_000;
  let known: { on: boolean; at: number; version?: string } | null = null;
  let asking = false;
  const ask = () => {
    if (asking) return;
    asking = true;
    void probeConnectorHub(deps.endpoint(), deps.fetchImpl).then(
      (result) => { known = { on: result.installed, at: now(), ...(result.version ? { version: result.version } : {}) }; },
      () => { known = { on: false, at: now() }; },
    ).finally(() => { asking = false; });
  };
  return {
    available(): boolean {
      if (!known || (!known.on && now() - known.at >= recheckOffMs)) ask();
      return known ? known.on : true;
    },
    version(): string | undefined {
      return known?.version;
    },
  };
}

export type ConnectorHubAvailability = ReturnType<typeof createConnectorHubAvailability>;
