import { describe, expect, it } from "vitest";

import { newSystemInput, sanitizeSystemInput } from "./systems.ts";

const valid = {
  name: "Job Application",
  description: "Hunt rules",
  objective: "Apply truthfully.",
  instructions: "Never invent experience.",
  contextSources: [{ kind: "project", ref: "proj-1" }],
  outputFormat: { kind: "text" },
  allowedTools: ["native:gmail.search_emails"],
};

describe("sanitizeSystemInput", () => {
  it("keeps a well-formed System", () => {
    const input = sanitizeSystemInput(valid);
    expect(input?.name).toBe("Job Application");
    expect(input?.contextSources).toEqual([{ kind: "project", ref: "proj-1" }]);
    expect(input?.allowedTools).toEqual(["native:gmail.search_emails"]);
  });

  it("rejects a System without a name", () => {
    expect(sanitizeSystemInput({ ...valid, name: "  " })).toBeUndefined();
    expect(sanitizeSystemInput({ ...valid, name: 42 })).toBeUndefined();
    expect(sanitizeSystemInput(null)).toBeUndefined();
  });

  it("rejects a JSON output format whose schema does not parse", () => {
    expect(sanitizeSystemInput({ ...valid, outputFormat: { kind: "json", schema: "{nope" } })).toBeUndefined();
    expect(sanitizeSystemInput({ ...valid, outputFormat: { kind: "json", schema: "{\"type\":\"object\"}" } })?.outputFormat)
      .toEqual({ kind: "json", schema: "{\"type\":\"object\"}" });
  });

  it("drops tool selectors that are not valid selectors", () => {
    const input = sanitizeSystemInput({ ...valid, allowedTools: ["native:gmail.search_emails", "not a selector", "native:*"] });
    expect(input?.allowedTools).toEqual(["native:gmail.search_emails", "native:*"]);
  });

  it("drops context sources with an unknown kind or an empty ref", () => {
    const input = sanitizeSystemInput({
      ...valid,
      contextSources: [
        { kind: "project", ref: "proj-1" },
        { kind: "web", ref: "https://example.test" },
        { kind: "note", ref: "  " },
      ],
    });
    expect(input?.contextSources).toEqual([{ kind: "project", ref: "proj-1" }]);
  });

  it("clamps long text instead of rejecting it", () => {
    const input = sanitizeSystemInput({ ...valid, name: "x".repeat(500) });
    expect(input?.name).toHaveLength(80);
  });

  it("builds a blank System", () => {
    expect(newSystemInput()).toMatchObject({ name: "", outputFormat: { kind: "text" }, allowedTools: [] });
  });
});
