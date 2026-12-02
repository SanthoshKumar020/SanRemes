import { classifyTool } from "./classify.ts";
import { describe, expect, it } from "vitest";

describe("classifyTool", () => {
  it("classifies workspace_apply as a file write, so the gate never lets it through unclassified", () => {
    expect(classifyTool("workspace_apply")).toBe("file-write");
  });

  it("still denies what it cannot classify", () => {
    expect(classifyTool("definitely_not_a_tool")).toBeNull();
    expect(classifyTool("write_file")).toBe("file-write");
    expect(classifyTool("read_file")).toBe("read");
  });
});
