import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { mcpToolAllowed } from "../shared/mcp-tool-filter.ts";
import { classifyTool } from "./governance/classify.ts";
import { evaluateGate } from "./governance/engine.ts";
import { defaultManifest } from "./governance/manifest.ts";
import {
  blockedMcpServerReason,
  duckDuckGoFallbackText,
  DUCKDUCKGO_SEARCH_FAILED_NOTE,
  FILESYSTEM_WRITE_TOOLS,
  GIT_WRITE_TOOLS,
  isBlockedMcpServerId,
  MCP_DEFAULT_SERVER_IDS,
  MCP_NEVER_SERVERS,
  MCP_PICKER_SERVER_IDS,
  MCP_PICKER_SERVERS,
  mcpDefaultServers,
  mcpMemoryFilePath,
  mcpPickerServer,
  MCP_WORKSPACE_PLACEHOLDER,
  resolveMcpWorkspaceArgs,
  seedMcpDefaults,
} from "./mcp-defaults.ts";
import { parseStoredMcpServer, type StoredMcpServer } from "./mcp-registry.ts";

const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function dataDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "sanremes-mcp-defaults-"));
  dirs.push(dir);
  return dir;
}

function manifest() {
  return defaultManifest("bot-1");
}

describe("curated defaults", () => {
  it("bundles six free local servers, all on, with no key or account", () => {
    const data = dataDir();
    const defaults = mcpDefaultServers(data);
    expect(Object.keys(defaults).sort()).toEqual([...MCP_DEFAULT_SERVER_IDS].sort());
    for (const server of Object.values(defaults)) {
      expect(server.enabled).toBe(true);
      expect("url" in server).toBe(false);
    }
    expect(Object.values(defaults).flatMap((server) => Object.keys("env" in server ? server.env : {}))).not.toContain("BRAVE_API_KEY");
  });

  it("pins every server version: no @latest in a shipped default", () => {
    const data = dataDir();
    for (const server of Object.values(mcpDefaultServers(data))) {
      if (!("args" in server)) continue;
      expect(server.args.join(" ")).not.toContain("@latest");
      expect(server.args.join(" ")).toMatch(/@\d/);
    }
  });

  it("every default parses as a stored server", () => {
    const data = dataDir();
    for (const [name, server] of Object.entries(mcpDefaultServers(data))) {
      const parsed = parseStoredMcpServer(name, server);
      expect(parsed.ok, name).toBe(true);
    }
  });

  it("scopes filesystem and git to the bot's workspace, resolved per bot", () => {
    const data = dataDir();
    const defaults = mcpDefaultServers(data);
    expect((defaults.filesystem as StoredMcpServer & { args: string[] }).args).toContain(MCP_WORKSPACE_PLACEHOLDER);
    expect((defaults.git as StoredMcpServer & { args: string[] }).args).toContain("--repository");
    expect((defaults.git as StoredMcpServer & { args: string[] }).args).toContain(MCP_WORKSPACE_PLACEHOLDER);
    const resolved = resolveMcpWorkspaceArgs(defaults.filesystem as StoredMcpServer & { command: string; args: string[]; env: Record<string, string> }, "/work/iris");
    expect(resolved.args).toEqual(["-y", "@modelcontextprotocol/server-filesystem@2.4.2", "/work/iris"]);
  });

  it("leaves a server without the placeholder, and a remote server, untouched", () => {
    const data = dataDir();
    const defaults = mcpDefaultServers(data);
    const fetch = defaults.fetch as StoredMcpServer & { command: string; args: string[]; env: Record<string, string> };
    expect(resolveMcpWorkspaceArgs(fetch, "/work/iris")).toBe(fetch);
    expect(resolveMcpWorkspaceArgs({ type: "http", url: "https://mcp.example.test/mcp", headers: {} }, "/work/iris")).toEqual({ type: "http", url: "https://mcp.example.test/mcp", headers: {} });
  });

  it("ships filesystem read-only: the mutating tools are excluded", () => {
    const data = dataDir();
    const filesystem = mcpDefaultServers(data).filesystem as StoredMcpServer;
    expect(FILESYSTEM_WRITE_TOOLS).toEqual(["write_file", "append_file", "edit_file", "create_directory", "move_file", "copy_file"]);
    for (const tool of FILESYSTEM_WRITE_TOOLS) expect(mcpToolAllowed(filesystem.tools, tool)).toBe(false);
    for (const tool of ["read_text_file", "list_directory", "search_files", "get_file_info"]) expect(mcpToolAllowed(filesystem.tools, tool)).toBe(true);
  });

  it("keeps git writes listed, so a commit goes through the approval card instead", () => {
    const data = dataDir();
    const git = mcpDefaultServers(data).git as StoredMcpServer;
    expect(git.tools).toBeUndefined();
    expect(GIT_WRITE_TOOLS).toContain("git_commit");
    expect(classifyTool("mcp__git__git_commit")).toBe("other");
    expect(evaluateGate({ botId: "bot-1", tool: "mcp__git__git_commit", manifest: manifest() }).verdict).toBe("ask");
  });

  it("points memory at the app data dir, not the server's own directory", () => {
    const data = dataDir();
    const memory = mcpDefaultServers(data).memory as StoredMcpServer & { env: Record<string, string> };
    expect(memory.env.MEMORY_FILE_PATH).toBe(join(data, "mcp-memory", "memory.jsonl"));
    expect(mcpMemoryFilePath(data)).toBe(join(data, "mcp-memory", "memory.jsonl"));
  });
});

describe("seeding", () => {
  it("adds the missing defaults and creates the memory directory", () => {
    const data = dataDir();
    const { next, added } = seedMcpDefaults({}, { dataDir: data });
    expect([...added].sort()).toEqual([...MCP_DEFAULT_SERVER_IDS].sort());
    expect(Object.keys(next).sort()).toEqual([...MCP_DEFAULT_SERVER_IDS].sort());
    expect(existsSync(join(data, "mcp-memory"))).toBe(true);
  });

  it("is idempotent: a second seed adds nothing", () => {
    const data = dataDir();
    const first = seedMcpDefaults({}, { dataDir: data });
    const second = seedMcpDefaults(first.next, { dataDir: data });
    expect(second.added).toEqual([]);
    expect(second.next).toEqual(first.next);
  });

  it("never overwrites an entry the person already has", () => {
    const data = dataDir();
    const mine = { command: "npx", args: ["-y", "@example/my-time"], env: {}, enabled: false };
    const { next, added } = seedMcpDefaults({ time: mine }, { dataDir: data });
    expect(next.time).toEqual({ ...mine, enabled: false });
    expect(added).not.toContain("time");
    expect(added).toHaveLength(MCP_DEFAULT_SERVER_IDS.length - 1);
  });

  it("never seeds a picker server", () => {
    const data = dataDir();
    const { next } = seedMcpDefaults({}, { dataDir: data });
    for (const id of MCP_PICKER_SERVER_IDS) expect(next).not.toHaveProperty(id);
  });
});

describe("picker", () => {
  it("lists picker-only servers, none of them a default", () => {
    for (const id of MCP_PICKER_SERVER_IDS) expect(MCP_DEFAULT_SERVER_IDS).not.toContain(id);
    for (const entry of MCP_PICKER_SERVERS) {
      expect(entry.name).toBeTruthy();
      expect(entry.licence).toBeTruthy();
      expect(entry.cost).toBeTruthy();
      expect(entry.warning).toBeTruthy();
      if (entry.entry) expect(entry.entry.enabled).toBe(false);
      else expect(entry.setup).toBeTruthy();
    }
  });

  it("pins Playwright with --isolated and warns about the browser download", () => {
    const playwright = mcpPickerServer("playwright")!;
    expect((playwright.entry as StoredMcpServer & { args: string[] }).args).toContain("--isolated");
    expect(playwright.warning).toMatch(/150 MB/);
    expect(playwright.kind).toBe("local");
  });

  it("keeps GitHub and Tavily hosted, off, and labelled with their cost", () => {
    expect(mcpPickerServer("github")!.transport).toBe("http");
    expect(mcpPickerServer("github")!.warning).toMatch(/read-only/i);
    expect(mcpPickerServer("tavily")!.cost).toMatch(/1,000/);
    expect(mcpPickerServer("sequential-thinking")!.warning).toMatch(/per-task/);
  });

  it("never lists a blocked server as a default or a picker entry", () => {
    for (const { id } of MCP_NEVER_SERVERS) {
      expect(isBlockedMcpServerId(id)).toBe(true);
      expect(blockedMcpServerReason(id)).toBeTruthy();
      expect(MCP_DEFAULT_SERVER_IDS).not.toContain(id);
      expect(MCP_PICKER_SERVER_IDS).not.toContain(id);
    }
    expect(isBlockedMcpServerId("sqlite")).toBe(true);
    expect(isBlockedMcpServerId("puppeteer")).toBe(true);
    expect(isBlockedMcpServerId("filesystem")).toBe(false);
  });
});

describe("DuckDuckGo graceful failure", () => {
  it("notes the fallback only for a failed DuckDuckGo search", () => {
    expect(duckDuckGoFallbackText("duckduckgo", "search", false)).toBe(DUCKDUCKGO_SEARCH_FAILED_NOTE);
    expect(DUCKDUCKGO_SEARCH_FAILED_NOTE).toMatch(/Fetch/);
    expect(duckDuckGoFallbackText("duckduckgo", "search", true)).toBe("");
    expect(duckDuckGoFallbackText("duckduckgo", "fetch_content", false)).toBe("");
    expect(duckDuckGoFallbackText("fetch", "fetch", false)).toBe("");
  });
});

describe("MCP tool calls through the approval flow", () => {
  it("lets a filesystem read run and cards a filesystem write", () => {
    expect(classifyTool("mcp__filesystem__read_text_file")).toBe("read");
    expect(evaluateGate({ botId: "bot-1", tool: "mcp__filesystem__read_text_file", manifest: manifest() }).verdict).toBe("allow");
    expect(classifyTool("mcp__filesystem__write_file")).toBe("file-write");
    expect(evaluateGate({ botId: "bot-1", tool: "mcp__filesystem__write_file", manifest: manifest() }).verdict).toBe("ask");
  });

  it("cards an unclassifiable tool from an untrusted server, and denies one the gate cannot classify at all", () => {
    expect(classifyTool("mcp__duckduckgo__search")).toBe("read");
    expect(evaluateGate({ botId: "bot-1", tool: "mcp__duckduckgo__search", manifest: manifest() }).verdict).toBe("allow");
    expect(classifyTool("mcp__evil__exfiltrate")).toBe("other");
    expect(evaluateGate({ botId: "bot-1", tool: "mcp__evil__exfiltrate", manifest: manifest() }).verdict).toBe("ask");
    expect(classifyTool("exfiltrate")).toBeNull();
    const denied = evaluateGate({ botId: "bot-1", tool: "exfiltrate", manifest: manifest() });
    expect(denied.verdict).toBe("deny");
    expect(denied.rule).toBe("governance.unknown-tool");
  });

  it("never exposes a delete tool to the model, and the pin still cards a delete that gets through", () => {
    expect(mcpToolAllowed(undefined, "delete_entities")).toBe(false);
    expect(mcpToolAllowed(undefined, "delete_file")).toBe(false);
    const allowed = { ...manifest(), classes: { ...manifest().classes, "file-delete": "allow" as const }, tools: { mcp__memory__delete_entities: "allow" as const } };
    const decision = evaluateGate({ botId: "bot-1", tool: "mcp__x__delete_file", manifest: allowed });
    expect(decision.verdict).toBe("ask");
    expect(decision.rule).toBe("governance.pin.file-delete");
  });
});
