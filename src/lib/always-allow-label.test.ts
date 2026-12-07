import { describe, expect, it } from "vitest";

import { alwaysAllowLabel, grantClassOfKey, grantClassWords } from "./always-allow-label";

describe("always-allowed entry labels", () => {
  it("reads a class grant in plain words and leaves anything else as saved", () => {
    expect(alwaysAllowLabel("tool-class:shell")).toBe("Always allow shell commands");
    expect(alwaysAllowLabel("tool-class:file-write")).toBe("Always allow file changes");
    expect(alwaysAllowLabel("tool-class:file-delete")).toBe("Always allow deleting files");
    expect(alwaysAllowLabel("tool-class:network")).toBe("Always allow web lookups");
    expect(alwaysAllowLabel("tool-class:read")).toBe("Always allow reading files");
    expect(alwaysAllowLabel("provider-tool:claude:linear:list_issues:0123456789abcdef"))
      .toBe("provider-tool:claude:linear:list_issues:0123456789abcdef");
    expect(alwaysAllowLabel("tool-class:other")).toBe("tool-class:other");
  });

  it("reads the class from a class key and nothing else", () => {
    expect(grantClassOfKey("tool-class:shell")).toBe("shell");
    expect(grantClassOfKey("provider-tool:claude:linear:list_issues:0123456789abcdef")).toBeNull();
    expect(grantClassOfKey(undefined)).toBeNull();
    expect(grantClassOfKey("tool-class:other")).toBeNull();
    expect(grantClassWords("shell")).toBe("shell commands");
    expect(grantClassWords("unmapped")).toBe("unmapped");
  });
});
