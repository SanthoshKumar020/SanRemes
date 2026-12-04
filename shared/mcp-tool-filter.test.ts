import { describe, expect, it } from "vitest";

import { isMcpToolGlob, isMcpToolName, mcpToolAllowed, mcpToolFilterOf, mcpToolGlobMatches, parseMcpToolFilter } from "./mcp-tool-filter.ts";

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
