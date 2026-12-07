// Curated free MCP servers: the defaults SanRemes bundles on, and the picker it offers.
// Every version below was verified against npm/PyPI on 2026-12-07 and is pinned: an unpinned
// `npx -y` can pull a new major on next launch. The catalogue behind these choices is
// ~/workspace/research_notes/free-mcp-server-catalog-20261206/report.md.
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import type { McpServerSpec } from "./contracts.ts";
import { parseStoredMcpServer, type StoredMcpServer } from "./mcp-registry.ts";

/** Versions checked 2026-12-07. Re-check before a release train: free-tier numbers move. */
export const MCP_DEFAULTS_CHECKED = "2026-12-07";

export const MCP_FILESYSTEM_PACKAGE = "@modelcontextprotocol/server-filesystem@2.4.2";
export const MCP_MEMORY_PACKAGE = "@modelcontextprotocol/server-memory@2.2.3";
export const MCP_SEQUENTIAL_THINKING_PACKAGE = "@modelcontextprotocol/server-sequential-thinking@2.2.1";
export const MCP_FETCH_PACKAGE = "mcp-server-fetch@2026.12.5";
export const MCP_GIT_PACKAGE = "mcp-server-git@2026.12.5";
export const MCP_TIME_PACKAGE = "mcp-server-time@2026.12.5";
export const MCP_DUCKDUCKGO_PACKAGE = "duckduckgo-mcp-server@0.7.0";
export const MCP_PLAYWRIGHT_PACKAGE = "@playwright/mcp@0.0.86";
export const MCP_CHROME_DEVTOOLS_PACKAGE = "chrome-devtools-mcp@1.15.0";

/** The reference servers need Node.js 24+ when run through npx, and the `uvx` ones need `uv`
 * installed: a server whose runtime is missing fails its health check and is reported off. */
// The spawn layer resolves npm `.cmd` shims on Windows (server/env-path.ts), so stored entries
// use plain `npx`/`uvx`; the upstream README's `cmd /c` wrapper is for clients that spawn raw.

/** Where the memory server's graph lives: the app's own data dir, never the server's own
 * directory, where an npx cache clear can delete it (upstream README, "Choosing where the
 * graph is stored"). The directory must already exist or every memory tool fails. */
export const MCP_MEMORY_DIR = "mcp-memory";
export const mcpMemoryFilePath = (dataDir: string): string => join(dataDir, MCP_MEMORY_DIR, "memory.jsonl");

/** Memory overlap, decided: SanRemes's Markdown memory (MEMORY.md, daily notes) stays the
 * canonical long-term memory. The MCP Memory server is a separate, queryable knowledge graph
 * for cross-session facts, stored under the app data dir. Nothing from MEMORY.md is imported
 * into it without the person's consent, and it needs a Clear/Export control in Settings. */
export const MCP_MEMORY_DECISION =
  "SanRemes Markdown memory stays canonical; the MCP Memory server is a separate local knowledge graph under the app data dir, with no auto-import from MEMORY.md.";

/** A default server's scope is the bot whose turn mounts it: `{workspace}` in an entry's args
 * is replaced with that bot's workspace folder when the server is started, so no bot reads
 * another bot's files. */
export const MCP_WORKSPACE_PLACEHOLDER = "{workspace}";

/** The filesystem server's mutating tools in 2.4.2, verified live: the server lists sixteen
 * tools, six of them mutating. The default ships read-only: these are excluded. */
export const FILESYSTEM_WRITE_TOOLS: readonly string[] = ["write_file", "append_file", "edit_file", "create_directory", "move_file", "copy_file"];
/** The git server's mutating tools (upstream README, 2026-12-06). These stay listed: a commit
 * is a governance `other` call, so it always asks a person first under the default manifest. */
export const GIT_WRITE_TOOLS: readonly string[] = ["git_commit", "git_add", "git_reset", "git_create_branch", "git_checkout", "git_merge"];

/** The six defaults: free, local, no key, no account, no cost. */
export const MCP_DEFAULT_SERVER_IDS: readonly string[] = ["filesystem", "fetch", "git", "memory", "time", "duckduckgo"];

export function mcpDefaultServers(dataDir: string): Record<string, StoredMcpServer> {
  return {
    filesystem: {
      command: "npx",
      args: ["-y", MCP_FILESYSTEM_PACKAGE, MCP_WORKSPACE_PLACEHOLDER],
      env: {},
      enabled: true,
      tools: { exclude: [...FILESYSTEM_WRITE_TOOLS] },
    },
    fetch: { command: "uvx", args: [MCP_FETCH_PACKAGE], env: {}, enabled: true },
    git: {
      command: "uvx",
      args: [MCP_GIT_PACKAGE, "--repository", MCP_WORKSPACE_PLACEHOLDER],
      env: {},
      enabled: true,
    },
    memory: {
      command: "npx",
      args: ["-y", MCP_MEMORY_PACKAGE],
      env: { MEMORY_FILE_PATH: mcpMemoryFilePath(dataDir) },
      enabled: true,
    },
    time: { command: "uvx", args: [MCP_TIME_PACKAGE], env: {}, enabled: true },
    duckduckgo: { command: "uvx", args: [MCP_DUCKDUCKGO_PACKAGE], env: {}, enabled: true },
  };
}

/** The DuckDuckGo server scrapes DuckDuckGo's HTML, so it can be throttled or break without
 * notice. A failed search tells the model to retry later, read a known URL with Fetch, or add
 * a metered search server from the picker. */
export const MCP_DUCKDUCKGO_SERVER = "duckduckgo";
export const DUCKDUCKGO_SEARCH_FAILED_NOTE =
  "DuckDuckGo search did not answer (it scrapes DuckDuckGo's pages, so it can be throttled or break without notice). Try again in a bit, use Fetch on a known URL instead, or add Tavily or Brave Search from the MCP picker.";

/** The note for a failed search on the DuckDuckGo default, or "" for any other server, tool, or success. */
export function duckDuckGoFallbackText(server: string, tool: string, ok: boolean): string {
  return !ok && server === MCP_DUCKDUCKGO_SERVER && tool === "search" ? DUCKDUCKGO_SEARCH_FAILED_NOTE : "";
}

export interface McpPickerEntry {
  id: string;
  name: string;
  kind: "local" | "hosted";
  transport: "stdio" | "http";
  licence: string;
  /** Whether it needs an account, key or sign-in the person must supply. */
  needsKey: boolean;
  cost: string;
  warning: string;
  /** The entry to save when the person adds it, or null when it cannot be added without a key or a choice first. */
  entry: StoredMcpServer | null;
  /** How to add it, when `entry` is null. */
  setup?: string;
}

/** Picker-only servers: off by default, added explicitly. Nothing here is ever seeded. */
export const MCP_PICKER_SERVERS: readonly McpPickerEntry[] = [
  {
    id: "playwright",
    name: "Playwright",
    kind: "local",
    transport: "stdio",
    licence: "Apache-2.0",
    needsKey: false,
    cost: "Free; no key",
    warning: "First run downloads a browser (~150 MB) and a running browser is heavy on a 7.2 GB laptop. Form submits, logins and purchases always ask first.",
    entry: { command: "npx", args: ["-y", MCP_PLAYWRIGHT_PACKAGE, "--isolated"], env: {}, enabled: false },
  },
  {
    id: "github",
    name: "GitHub",
    kind: "hosted",
    transport: "http",
    licence: "MIT",
    needsKey: true,
    cost: "Free server; some tools need a paid Copilot licence or GitHub Code Security",
    warning: "Default to read-only: use the server's read-only mode and scope a token narrowly. Never store a token in plaintext config; use the Vault.",
    entry: { type: "http", url: "https://api.githubcopilot.com/mcp/", headers: {}, enabled: false },
  },
  {
    id: "tavily",
    name: "Tavily",
    kind: "hosted",
    transport: "http",
    licence: "MIT",
    needsKey: true,
    cost: "1,000 API credits/month free, no credit card; ~$0.008/credit after",
    warning: "Hosted: search queries go to Tavily's servers. Prefer OAuth over a pasted key.",
    entry: { type: "http", url: "https://mcp.tavily.com/mcp", headers: {}, enabled: false },
  },
  {
    id: "sequential-thinking",
    name: "Sequential Thinking",
    kind: "local",
    transport: "stdio",
    licence: "MIT",
    needsKey: false,
    cost: "Free; no key",
    warning: "A reasoning aid, not a capability: enable per-task for complex planning or debugging. Its token cost may exceed its benefit on a small local brain.",
    entry: { command: "npx", args: ["-y", MCP_SEQUENTIAL_THINKING_PACKAGE], env: {}, enabled: false },
  },
  {
    id: "chrome-devtools",
    name: "Chrome DevTools",
    kind: "local",
    transport: "stdio",
    licence: "Apache-2.0",
    needsKey: false,
    cost: "Free; no key",
    warning: "The alternative browser server to Playwright: deeper for debugging web work, narrower for general browsing. Pick one browser server, not both.",
    entry: { command: "npx", args: ["-y", MCP_CHROME_DEVTOOLS_PACKAGE], env: {}, enabled: false },
  },
  {
    id: "exa",
    name: "Exa",
    kind: "hosted",
    transport: "http",
    licence: "MIT",
    needsKey: true,
    cost: "Free to try; $10/month credit, no payment method",
    warning: "Hosted: queries go to Exa's servers. Agent mode needs OAuth or a key.",
    entry: { type: "http", url: "https://mcp.exa.ai/mcp", headers: {}, enabled: false },
  },
  {
    id: "context7",
    name: "Context7",
    kind: "hosted",
    transport: "http",
    licence: "Upstream library docs; verify at bundling",
    needsKey: true,
    cost: "1,000 API calls/month free for public libraries",
    warning: "Docs lookup for dev work only; queries go to Upstash/Context7.",
    entry: null,
    setup: "Sign in with OAuth or an API key, then add the hosted server from context7.com.",
  },
  {
    id: "dbhub",
    name: "DBHub (SQLite alternative)",
    kind: "local",
    transport: "stdio",
    licence: "MIT",
    needsKey: false,
    cost: "Free; no key",
    warning: "The maintained SQLite alternative (the archived SQLite server has an unpatched SQL-injection vulnerability). Default it to read-only: SELECT and schema only, writes behind approval, pointed at a copy of the database, never the live file.",
    entry: null,
    setup: "Confirm its read-only flag in the DBHub README, then add it with that flag set.",
  },
  {
    id: "markitdown",
    name: "MarkItDown document conversion",
    kind: "local",
    transport: "stdio",
    licence: "MIT",
    needsKey: false,
    cost: "Free; no key",
    warning: "Heavy: the full install is ~450 MB on disk. The official MCP package sends telemetry to Microsoft by default: verify it is off before enabling.",
    entry: null,
    setup: "Install MarkItDown with telemetry disabled, then add the community markitdown-mcp server.",
  },
  {
    id: "desktop-commander",
    name: "Desktop Commander",
    kind: "local",
    transport: "stdio",
    licence: "MIT",
    needsKey: false,
    cost: "Free; no key",
    warning: "This gives the agent full shell access as your Windows user. Its own SECURITY.md says its guardrails are not a security sandbox: commands can bypass folder limits. Enable only behind an explicit approval screen, and prefer its Docker-isolated install where Docker exists.",
    entry: null,
    setup: "Add it only from the explicit approval screen in Settings, never silently.",
  },
  {
    id: "brave-search",
    name: "Brave Search",
    kind: "hosted",
    transport: "http",
    licence: "MIT",
    needsKey: true,
    cost: "Needs a Brave Search API key; $5 per 1,000 searches after $5/month free credit; a card may be requested",
    warning: "The server is free, the API is not. Never auto-enable.",
    entry: null,
    setup: "Create a Brave Search API key, save it in the Vault, then add @brave/brave-search-mcp-server with BRAVE_API_KEY set.",
  },
];

export const MCP_PICKER_SERVER_IDS: readonly string[] = MCP_PICKER_SERVERS.map((entry) => entry.id);

export function mcpPickerServer(id: string): McpPickerEntry | undefined {
  return MCP_PICKER_SERVERS.find((entry) => entry.id === id);
}

/** Servers that must never be bundled or seeded: archived, unmaintained, and — for SQLite —
 * carrying an unpatched SQL-injection vulnerability disclosed June 2025. */
export const MCP_NEVER_SERVERS: readonly { id: string; reason: string }[] = [
  { id: "sqlite", reason: "Archived; unpatched SQL-injection vulnerability disclosed June 2025. Use DBHub instead." },
  { id: "puppeteer", reason: "Archived; superseded by Playwright." },
];

export function isBlockedMcpServerId(id: string): boolean {
  return MCP_NEVER_SERVERS.some((entry) => entry.id === id);
}

export function blockedMcpServerReason(id: string): string | undefined {
  return MCP_NEVER_SERVERS.find((entry) => entry.id === id)?.reason;
}

/** A stdio server's args with `{workspace}` replaced by the bot's workspace folder. Remote
 * servers have no args to scope and pass through unchanged. */
export function resolveMcpWorkspaceArgs<T extends McpServerSpec>(server: T, workspaceDir: string): T {
  if (!("command" in server)) return server;
  if (!server.args.some((arg) => arg.includes(MCP_WORKSPACE_PLACEHOLDER))) return server;
  return { ...server, args: server.args.map((arg) => arg.split(MCP_WORKSPACE_PLACEHOLDER).join(workspaceDir)) };
}

export interface SeededMcpDefaults {
  next: Record<string, unknown>;
  added: string[];
}

/** Adds the missing defaults to a config's `mcpServers`, and nothing else: an entry the
 * person already has — under any of these names — is never overwritten, picker servers are
 * never added, and a name that fails validation is skipped. The memory graph's directory is
 * created so the memory server can start. */
export function seedMcpDefaults(current: Record<string, unknown>, options: { dataDir: string }): SeededMcpDefaults {
  const next: Record<string, unknown> = { ...current };
  const added: string[] = [];
  for (const [name, server] of Object.entries(mcpDefaultServers(options.dataDir))) {
    if (Object.hasOwn(next, name)) continue;
    const parsed = parseStoredMcpServer(name, server);
    if (!parsed.ok) continue;
    next[name] = parsed.server;
    added.push(name);
  }
  if (Object.hasOwn(next, "memory")) {
    try {
      mkdirSync(join(options.dataDir, MCP_MEMORY_DIR), { recursive: true, mode: 0o700 });
    } catch {}
  }
  return { next, added };
}
