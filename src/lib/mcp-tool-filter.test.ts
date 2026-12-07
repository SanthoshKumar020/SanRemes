import { describe, expect, it } from "vitest";

import { parseExcludeGlobs, toolFilterBody, visibleToolNames } from "./mcp-tool-filter";

const ALL = ["read_issue", "write_issue", "admin_reset", "debug_trace"];

describe("parseExcludeGlobs", () => {
  it("splits on commas, spaces and newlines and drops repeats", () => {
    expect(parseExcludeGlobs("admin_*, debug.? admin_*")).toEqual({ ok: true, globs: ["admin_*", "debug.?"] });
  });

  it("rejects a pattern with a character outside the glob set", () => {
    expect(parseExcludeGlobs("admin_*, bad/name")).toEqual({ ok: false, error: "bad/name" });
  });

  it("accepts an empty field", () => {
    expect(parseExcludeGlobs("  ")).toEqual({ ok: true, globs: [] });
  });
});

describe("toolFilterBody", () => {
  it("saves the ticked names in probe order as the include list", () => {
    expect(toolFilterBody(ALL, new Set(["write_issue", "read_issue"]), "")).toEqual({
      ok: true, tools: { include: ["read_issue", "write_issue"] },
    });
  });

  it("clears the filter when every tool is ticked and no pattern is given", () => {
    expect(toolFilterBody(ALL, new Set(ALL), "")).toEqual({ ok: true, tools: {} });
  });

  it("hides every tool when none is ticked", () => {
    expect(toolFilterBody(ALL, new Set(), "")).toEqual({ ok: true, tools: { include: [] } });
  });

  it("keeps exclude patterns beside the include list", () => {
    expect(toolFilterBody(ALL, new Set(ALL), "debug_*")).toEqual({
      ok: true, tools: { exclude: ["debug_*"] },
    });
  });

  it("refuses a bad pattern and saves nothing", () => {
    expect(toolFilterBody(ALL, new Set(ALL), "bad/name")).toEqual({ ok: false, error: "bad/name" });
  });
});

describe("visibleToolNames", () => {
  it("shows every tool with no filter", () => {
    expect(visibleToolNames(ALL, undefined)).toEqual(ALL);
  });

  it("shows only the included tools, in probe order", () => {
    expect(visibleToolNames(ALL, { include: ["write_issue"] })).toEqual(["write_issue"]);
  });

  it("hides tools matching an exclude glob", () => {
    expect(visibleToolNames(ALL, { exclude: ["admin_*", "debug_*"] })).toEqual(["read_issue", "write_issue"]);
  });
});
