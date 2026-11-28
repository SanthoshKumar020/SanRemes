import { describe, expect, it } from "vitest";

import type { SystemRecord } from "../../shared/systems.ts";
import { intersectToolScope, renderSystemBlock, systemJsonMode } from "./render.ts";

const system: SystemRecord = {
  id: "system-test",
  name: "Test",
  description: "",
  objective: "Test things.",
  instructions: "Be thorough.",
  contextSources: [
    { kind: "project", ref: "proj-1" },
    { kind: "project", ref: "proj-2" },
    { kind: "file", ref: "notes/plan.md" },
    { kind: "note", ref: "Ask before sending anything." },
  ],
  outputFormat: { kind: "json", schema: "{\"type\":\"object\"}" },
  allowedTools: ["native:gmail.search_emails"],
  version: 3,
  createdAt: 0,
  updatedAt: 0,
};

const context = {
  threadProjectIds: ["proj-2"],
  resolveProjectContext: (id: string) => (id === "proj-1" ? "Project one context." : undefined),
};

describe("renderSystemBlock", () => {
  it("renders objective, instructions, output schema and tools", () => {
    const block = renderSystemBlock(system, context);
    expect(block).toContain("<attached_system name=\"Test\" version=\"3\">");
    expect(block).toContain("Objective: Test things.");
    expect(block).toContain("Instructions:\nBe thorough.");
    expect(block).toContain("respond with JSON matching this schema:\n{\"type\":\"object\"}");
    expect(block).toContain("use only these tools: native:gmail.search_emails");
  });

  it("inlines a named project, notes one already attached, and flags an unknown one", () => {
    const block = renderSystemBlock(system, context);
    expect(block).toContain("Project proj-1:\nProject one context.");
    expect(block).toContain("Project proj-2 is already attached to this chat");
    expect(block).toContain("Consult the file at notes/plan.md");
    expect(block).toContain("Note Ask before sending anything.");
  });

  it("flags a named project it cannot find instead of guessing", () => {
    const block = renderSystemBlock({ ...system, contextSources: [{ kind: "project", ref: "proj-9" }] }, context);
    expect(block).toContain("Project proj-9 could not be found");
  });
});

describe("systemJsonMode", () => {
  it("is true only for a JSON output format", () => {
    expect(systemJsonMode(system)).toBe(true);
    expect(systemJsonMode({ ...system, outputFormat: { kind: "text" } })).toBe(false);
  });
});

describe("intersectToolScope", () => {
  it("leaves the bot scope alone when the System restricts nothing", () => {
    const scope = { allow: ["native:foo"], deny: ["native:bar"] };
    expect(intersectToolScope(scope, [])).toBe(scope);
  });

  it("uses the System list when the bot has no allow list", () => {
    expect(intersectToolScope(undefined, ["native:a"])).toEqual({ allow: ["native:a"] });
    expect(intersectToolScope({ deny: ["native:b"] }, ["native:a"])).toEqual({ allow: ["native:a"], deny: ["native:b"] });
  });

  it("keeps only the tools both lists name", () => {
    expect(intersectToolScope({ allow: ["native:a", "native:b"] }, ["native:b", "native:c"]))
      .toEqual({ allow: ["native:b"] });
  });

  it("treats a wildcard allow as covering the tools under it", () => {
    expect(intersectToolScope({ allow: ["native:*"] }, ["native:a"])).toEqual({ allow: ["native:a"] });
    expect(intersectToolScope({ allow: ["mcp:gmail:*"] }, ["mcp:gmail:search", "mcp:drive:list"]))
      .toEqual({ allow: ["mcp:gmail:search"] });
  });

  it("falls back to the System list when the two lists name nothing in common", () => {
    expect(intersectToolScope({ allow: ["native:a"] }, ["native:b"])).toEqual({ allow: ["native:b"] });
  });
});
