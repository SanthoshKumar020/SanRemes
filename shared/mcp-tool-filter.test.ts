import { describe, expect, it } from "vitest";

import {
  applyMcpToolFilter,
  describeMcpToolFilter,
  isMcpToolDenied,
  matchesToolGlob,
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
