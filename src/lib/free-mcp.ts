import type { ConnectorInventory } from "@/lib/connected-apps";
import { hasActiveConnection, type ConnectorStatus } from "@/lib/connector-status";
import { mcpServerConnected } from "@/lib/hosted-mcp-apps";
import { runMcpSignIn } from "@/lib/mcp-sign-in";

export interface FreeMcpTool {
  /** The company-pack slug this free connection satisfies. */
  readonly slug: string;
  /** The name its server is added under (then `-2`, `-3`…), matching `server/free-mcp-servers.json`. */
  readonly serverName: string;
  /** The provider's own hosted MCP endpoint. A server is this tool only at exactly this address. */
  readonly url: string;
  /** Extra setup stands between the person and sign-in (their own cloud project, a registered app,
   *  an admin's approval): the row is labelled limited and safe to skip. */
  readonly limited: boolean;
}

/** Pack tools with a free MCP route, per `server/free-mcp-servers.json`. Figma is absent: its
 *  server does not accept SanRemes yet, so it is never offered as a connection. */
export const FREE_MCP_TOOLS: readonly FreeMcpTool[] = [
  { slug: "github", serverName: "github", url: "https://api.githubcopilot.com/mcp/", limited: false },
  { slug: "notion", serverName: "notion", url: "https://mcp.notion.com/mcp", limited: false },
  { slug: "slack", serverName: "slack", url: "https://mcp.slack.com/mcp", limited: true },
  { slug: "gmail", serverName: "google-gmail", url: "https://gmailmcp.googleapis.com/mcp/v1", limited: true },
  { slug: "googledrive", serverName: "google-drive", url: "https://drivemcp.googleapis.com/mcp/v1", limited: true },
  { slug: "googledocs", serverName: "google-docs", url: "https://docsmcp.googleapis.com/mcp/v1", limited: true },
  { slug: "googlesheets", serverName: "google-sheets", url: "https://sheetsmcp.googleapis.com/mcp/v1", limited: true },
];

export function freeMcpTool(slug: string): FreeMcpTool | undefined {
  return FREE_MCP_TOOLS.find((tool) => tool.slug === slug);
}

export interface FreeMcpServer {
  name: string;
  type?: string;
  url?: string;
  enabled: boolean;
  auth?: "signed-in" | "needs-sign-in";
  headerKeys?: readonly string[];
  /** The bot whose own server this is; a company row never borrows one bot's server. */
  bot?: string;
}

function isToolServer(server: FreeMcpServer, tool: FreeMcpTool): boolean {
  if (!server.url || (server.type !== undefined && server.type !== "http")) return false;
  let address: URL;
  try { address = new URL(server.url); } catch { return false; }
  if (address.search || address.hash || address.username || address.password) return false;
  const own = new URL(tool.url);
  const path = (value: string) => value.length > 1 ? value.replace(/\/+$/, "") : value;
  return address.origin === own.origin && path(address.pathname) === path(own.pathname);
}

/** The same "connected" rule Apps shows for a person's own MCP server, so a tool reads the same
 *  in the wizard, the Overview and Apps. */
export function freeMcpConnected(tool: FreeMcpTool, servers: readonly FreeMcpServer[]): boolean {
  return servers.some((server) => !server.bot && isToolServer(server, tool) && mcpServerConnected(server));
}

/** One connected map for a company's tools, from both inventories: a live Apps account or a
 *  connected free MCP server each count, whichever route the person took. */
export function companyConnections(
  tools: readonly { slug: string }[],
  services: Readonly<Record<string, ConnectorStatus>>,
  servers: readonly FreeMcpServer[],
): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  for (const entry of tools) {
    const free = freeMcpTool(entry.slug);
    next[entry.slug] = hasActiveConnection(services[entry.slug]) || (free !== undefined && freeMcpConnected(free, servers));
  }
  return next;
}

export interface CompanyConnectionRead {
  connected: Record<string, boolean>;
  /** False when only one inventory could be read: its positives count, but nothing it cannot
   *  see may flip a connected row back. */
  complete: boolean;
}

/** Read both inventories for a company's tools. Null when neither could be read. */
export async function readCompanyConnections(
  tools: readonly { slug: string }[],
  readApps: () => Promise<ConnectorInventory>,
  readServers: () => Promise<readonly FreeMcpServer[]>,
): Promise<CompanyConnectionRead | null> {
  const [apps, servers] = await Promise.allSettled([readApps(), readServers()]);
  const appsRead = apps.status === "fulfilled" && apps.value.authoritative ? apps.value.services : null;
  const serversRead = servers.status === "fulfilled" ? servers.value : null;
  if (appsRead === null && serversRead === null) return null;
  return {
    connected: companyConnections(tools, appsRead ?? {}, serversRead ?? []),
    complete: appsRead !== null && serversRead !== null,
  };
}

/** Fold a read into what the rows already show: a partial read only adds connections. */
export function applyCompanyConnectionRead(
  previous: Readonly<Record<string, boolean>>,
  read: CompanyConnectionRead,
): Record<string, boolean> {
  if (read.complete) return { ...read.connected };
  const next = { ...previous };
  for (const [slug, connected] of Object.entries(read.connected)) {
    if (connected) next[slug] = true;
    else if (!(slug in next)) next[slug] = false;
  }
  return next;
}

type Api = (path: string, init?: { method?: string; body?: string }) => Promise<any>;

/** Connect a tool through its provider's own MCP server: add it switched off, sign in on the
 *  provider's page, prove it answers, then switch it on. An already-connected server is left
 *  exactly as it is. Throws with the reason when any step does not finish. */
export async function connectFreeMcpTool(
  slug: string,
  deps: { api: Api; open: (url: string) => Promise<unknown> },
): Promise<void> {
  const tool = freeMcpTool(slug);
  if (!tool) throw new Error(`no free connection for ${slug}`);
  const listed = async (): Promise<FreeMcpServer[]> => (await deps.api("/api/mcp/servers")).servers ?? [];
  let servers = await listed();
  if (freeMcpConnected(tool, servers)) return;
  let server = servers.find((candidate) => !candidate.bot && isToolServer(candidate, tool));
  if (!server) {
    const names = new Set(servers.map((candidate) => candidate.name));
    let name = tool.serverName;
    for (let suffix = 2; names.has(name); suffix++) name = `${tool.serverName}-${suffix}`;
    servers = (await deps.api("/api/mcp/servers", {
      method: "POST",
      body: JSON.stringify({ name, type: "http", url: tool.url, enabled: false }),
    })).servers ?? [];
    server = servers.find((candidate) => candidate.name === name && isToolServer(candidate, tool));
    if (!server) throw new Error("the connection could not be set up");
  }
  if (server.auth !== "signed-in" && !server.headerKeys?.some((name) => name.toLowerCase() === "authorization")) {
    const result = await runMcpSignIn(server.name, { api: deps.api, open: async (url) => { await deps.open(url); } });
    if (result.phase !== "succeeded") {
      throw new Error(result.message || "sign-in did not finish");
    }
  }
  const tested = await deps.api(`/api/mcp/servers/${encodeURIComponent(server.name)}/test`, { method: "POST" });
  if (!tested?.ok) throw new Error(typeof tested?.error === "string" && tested.error ? tested.error : "the connection did not answer");
  await deps.api(`/api/mcp/servers/${encodeURIComponent(server.name)}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled: true }),
  });
}
