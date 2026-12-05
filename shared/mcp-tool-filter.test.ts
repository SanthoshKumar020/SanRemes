import { describe, expect, it } from "vitest";

import {
  applyMcpToolFilter,
  describeMcpToolFilter,
  isMcpToolDenied,
  isMcpToolGlob,
  isMcpToolName,
  matchesToolGlob,
  mcpToolAllowed,
  mcpToolFilterOf,
  mcpToolGlobMatches,
  parseMcpToolFilter,
  parseMcpToolFilterEnv,
} from "./mcp-tool-filter.ts";

const TOOLS = ["get_system_health", "list_bots", "list_channels", "send_bot_message", "create_bot"];

describe("matchesToolGlob", () => {
  it("matches whole names, * runs and ? single characters", () => {
    expect(matchesToolGlob("list_bots", "list_bots")).toBe(true);
    expect(matchesToolGlob("list_bots", "list_channels")).toBe(false);
    expect(matchesToolGlob("list_*", "list_bots")).toBe(true);
    expect(matchesToolGlob("list_*", "get_system_health")).toBe(false);
    expect(matchesToolGlob("*", "send_bot_message")).toBe(true);
    expect(matchesToolGlob("list_bot?", "list_bots")).toBe(true);
    expect(matchesToolGlob("list_bot?", "list_bot")).toBe(false);
  });

  it("treats regex characters in a pattern as literal text", () => {
    expect(matchesToolGlob("list.bots", "list_bots")).toBe(false);
    expect(matchesToolGlob("list.bots", "list.bots")).toBe(true);
  });
});

describe("isMcpToolDenied", () => {
  it("refuses secret, credential, approval and deletion shapes", () => {
    for (const name of ["read_secret", "get_credential", "revoke_token", "set_password", "rotate_api_key", "approve_request", "remember_grant", "delete_bot"]) {
      expect(isMcpToolDenied(name)).toBe(true);
    }
  });

  it("leaves the server's own tools alone", () => {
    for (const name of TOOLS) expect(isMcpToolDenied(name)).toBe(false);
  });
});

describe("applyMcpToolFilter", () => {
  it("exposes everything with an empty filter", () => {
    expect(applyMcpToolFilter(TOOLS, {})).toEqual({ allowed: TOOLS, excluded: [] });
  });

  it("narrows with include globs and hides with exclude globs", () => {
    expect(applyMcpToolFilter(TOOLS, { include: ["list_*"] })).toEqual({
      allowed: ["list_bots", "list_channels"],
      excluded: ["get_system_health", "send_bot_message", "create_bot"],
    });
    expect(applyMcpToolFilter(TOOLS, { include: ["list_*"], exclude: ["list_channels"] })).toEqual({
      allowed: ["list_bots"],
      excluded: ["get_system_health", "list_channels", "send_bot_message", "create_bot"],
    });
  });

  it("never exposes a denied tool, even when included by name", () => {
    expect(applyMcpToolFilter(["list_bots", "delete_bot", "read_secret"], { include: ["*"] })).toEqual({
      allowed: ["list_bots"],
      excluded: ["delete_bot", "read_secret"],
    });
  });

  it("keeps input order and drops duplicates", () => {
    expect(applyMcpToolFilter(["list_bots", "list_bots", "create_bot"], {})).toEqual({
      allowed: ["list_bots", "create_bot"],
      excluded: [],
    });
  });
});

describe("parseMcpToolFilterEnv", () => {
  it("splits comma lists, trims spaces and drops empties", () => {
    expect(parseMcpToolFilterEnv({ SANREMES_MCP_TOOLS: "list_*, get_system_health", SANREMES_MCP_EXCLUDE: "list_channels, " })).toEqual({
      include: ["list_*", "get_system_health"],
      exclude: ["list_channels"],
    });
  });

  it("is empty when neither variable is set", () => {
    expect(parseMcpToolFilterEnv({})).toEqual({ include: [], exclude: [] });
  });
});

describe("describeMcpToolFilter", () => {
  it("states the count, and names what was excluded", () => {
    expect(describeMcpToolFilter(20, [])).toBe("MCP tools: 20 of 20 exposed");
    expect(describeMcpToolFilter(20, ["send_bot_message", "create_bot"])).toBe(
      "MCP tools: 18 of 20 exposed (excluded: send_bot_message, create_bot)",
    );
  });
});

describe("parseMcpToolFilter", () => {
  it("accepts an include list of exact names and an exclude list of globs", () => {
    expect(parseMcpToolFilter({ include: ["search", "get_issue"], exclude: ["admin_*", "debug.?"] })).toEqual({
      ok: true,
      filter: { include: ["search", "get_issue"], exclude: ["admin_*", "debug.?"] },
    });
  });

  it("keeps an explicitly empty include list, which admits no tool", () => {
    expect(parseMcpToolFilter({ include: [], exclude: [] })).toEqual({ ok: true, filter: { include: [], exclude: [] } });
    expect(parseMcpToolFilter(undefined)).toEqual({ ok: true, filter: {} });
  });

  it("dedupes entries", () => {
    expect(parseMcpToolFilter({ include: ["search", "search"] })).toEqual({ ok: true, filter: { include: ["search"] } });
  });

  it("refuses wildcards in include, control characters, and unknown keys", () => {
    expect(parseMcpToolFilter({ include: ["search_*"] }).ok).toBe(false);
    expect(parseMcpToolFilter({ include: ["bad name"] }).ok).toBe(false);
    expect(parseMcpToolFilter({ include: ["bad\nname"] }).ok).toBe(false);
    expect(parseMcpToolFilter({ exclude: ["a/b"] }).ok).toBe(false);
    expect(parseMcpToolFilter({ only: ["search"] }).ok).toBe(false);
    expect(parseMcpToolFilter({ include: "search" }).ok).toBe(false);
    expect(parseMcpToolFilter("search").ok).toBe(false);
  });

  it("caps each list at 256 entries", () => {
    expect(parseMcpToolFilter({ include: Array.from({ length: 257 }, (_, i) => `tool_${i}`) }).ok).toBe(false);
  });
});

describe("mcpToolAllowed", () => {
  it("admits everything without a filter", () => {
    expect(mcpToolAllowed(undefined, "anything")).toBe(true);
    expect(mcpToolAllowed({}, "anything")).toBe(true);
  });

  it("admits only the include list when one is set, and none when it is empty", () => {
    expect(mcpToolAllowed({ include: ["search"] }, "search")).toBe(true);
    expect(mcpToolAllowed({ include: ["search"] }, "other")).toBe(false);
    expect(mcpToolAllowed({ include: [] }, "search")).toBe(false);
  });

  it("refuses exclude globs, with include winning only for its own names", () => {
    expect(mcpToolAllowed({ exclude: ["admin_*"] }, "admin_reset")).toBe(false);
    expect(mcpToolAllowed({ exclude: ["admin_*"] }, "search")).toBe(true);
    expect(mcpToolAllowed({ include: ["search", "admin_reset"], exclude: ["admin_*"] }, "admin_reset")).toBe(false);
    expect(mcpToolAllowed({ include: ["search", "admin_reset"], exclude: ["admin_*"] }, "search")).toBe(true);
  });
});

describe("mcpToolGlobMatches", () => {
  it("matches * across any run and ? across one character", () => {
    expect(mcpToolGlobMatches("admin_*", "admin_reset")).toBe(true);
    expect(mcpToolGlobMatches("admin_*", "admin_")).toBe(true);
    expect(mcpToolGlobMatches("admin_*", "user_admin_reset")).toBe(false);
    expect(mcpToolGlobMatches("debug.?", "debug.a")).toBe(true);
    expect(mcpToolGlobMatches("debug.?", "debug.ab")).toBe(false);
    expect(mcpToolGlobMatches("*", "anything")).toBe(true);
  });

  it("treats dots and other regex characters literally", () => {
    expect(mcpToolGlobMatches("a.b", "a.b")).toBe(true);
    expect(mcpToolGlobMatches("a.b", "axb")).toBe(false);
    expect(mcpToolGlobMatches("a+b", "a+b")).toBe(true);
    expect(mcpToolGlobMatches("a+b", "aab")).toBe(false);
  });
});

describe("isMcpToolName / isMcpToolGlob", () => {
  it("accepts plain names and rejects wildcards in names", () => {
    expect(isMcpToolName("search_repos")).toBe(true);
    expect(isMcpToolName("search-repos.v2")).toBe(true);
    expect(isMcpToolName("search_*")).toBe(false);
    expect(isMcpToolName("")).toBe(false);
    expect(isMcpToolGlob("search_*")).toBe(true);
    expect(isMcpToolGlob("search_repos")).toBe(true);
    expect(isMcpToolGlob("bad name")).toBe(false);
  });
});

describe("mcpToolFilterOf", () => {
  it("reads a server spec's filter and ignores anything invalid", () => {
    expect(mcpToolFilterOf({ name: "github", tools: { include: ["search"] } })).toEqual({ include: ["search"] });
    expect(mcpToolFilterOf({ name: "github" })).toBeUndefined();
    expect(mcpToolFilterOf({ name: "github", tools: { include: ["bad name"] } })).toBeUndefined();
    expect(mcpToolFilterOf({ name: "github", tools: "search" })).toBeUndefined();
    expect(mcpToolFilterOf(null)).toBeUndefined();
    expect(mcpToolFilterOf("github")).toBeUndefined();
  });
});

describe("reconciliation: one deny list for both readings", () => {
  it("mcpToolAllowed also refuses a denied name, even when included by name", () => {
    expect(mcpToolAllowed({ include: ["delete_bot"] }, "delete_bot")).toBe(false);
    expect(mcpToolAllowed(undefined, "delete_bot")).toBe(false);
    expect(mcpToolAllowed(undefined, "list_bots")).toBe(true);
  });

  it("both readings agree a denied tool never passes", () => {
    expect(applyMcpToolFilter(["delete_bot"], { include: ["delete_bot"] })).toEqual({ allowed: [], excluded: ["delete_bot"] });
    expect(mcpToolAllowed({ include: ["delete_bot"] }, "delete_bot")).toBe(false);
  });
});
