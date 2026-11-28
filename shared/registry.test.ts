import { describe, expect, it } from "vitest";

import { compareVersions, parseVersion, parseVersionRange, satisfiesVersion, systemVersionString, validateCatalog, type RegistryEntry } from "./registry.ts";

describe("parseVersion", () => {
  it("parses x.y.z", () => {
    expect(parseVersion("1.2.3")).toEqual([1, 2, 3]);
    expect(parseVersion(" 10.0.1 ")).toEqual([10, 0, 1]);
  });

  it("rejects anything else", () => {
    expect(parseVersion("1.2")).toBeUndefined();
    expect(parseVersion("v1.2.3")).toBeUndefined();
    expect(parseVersion("1.2.3.4")).toBeUndefined();
    expect(parseVersion("")).toBeUndefined();
  });
});

describe("compareVersions", () => {
  it("orders numerically, not lexicographically", () => {
    expect(compareVersions("1.10.0", "1.2.0")).toBe(1);
    expect(compareVersions("1.2.0", "1.2.0")).toBe(0);
    expect(compareVersions("0.9.9", "1.0.0")).toBe(-1);
  });
});

describe("satisfiesVersion", () => {
  it("matches exact versions", () => {
    expect(satisfiesVersion("1.2.3", "1.2.3")).toBe(true);
    expect(satisfiesVersion("1.2.4", "1.2.3")).toBe(false);
  });

  it("matches caret ranges", () => {
    expect(satisfiesVersion("1.9.9", "^1.2.0")).toBe(true);
    expect(satisfiesVersion("2.0.0", "^1.2.0")).toBe(false);
    expect(satisfiesVersion("0.2.9", "^0.2.3")).toBe(true);
    expect(satisfiesVersion("0.3.0", "^0.2.3")).toBe(false);
    expect(satisfiesVersion("0.0.3", "^0.0.3")).toBe(true);
    expect(satisfiesVersion("0.0.4", "^0.0.3")).toBe(false);
  });

  it("matches comparator pairs", () => {
    expect(satisfiesVersion("1.5.0", ">=1.0.0 <2.0.0")).toBe(true);
    expect(satisfiesVersion("2.0.0", ">=1.0.0 <2.0.0")).toBe(false);
    expect(satisfiesVersion("0.9.0", ">=1.0.0 <2.0.0")).toBe(false);
    expect(satisfiesVersion("1.0.0", ">1.0.0")).toBe(false);
    expect(satisfiesVersion("1.0.1", ">1.0.0")).toBe(true);
    expect(satisfiesVersion("2.0.0", "<=2.0.0")).toBe(true);
  });

  it("matches a star and rejects junk", () => {
    expect(satisfiesVersion("9.9.9", "*")).toBe(true);
    expect(satisfiesVersion("1.0.0", "banana")).toBe(false);
    expect(satisfiesVersion("1.0.0", ">=1.0.0 <1.0.0")).toBe(false);
    expect(satisfiesVersion("not-a-version", "1.0.0")).toBe(false);
  });

  it("rejects ranges with more than two comparators", () => {
    expect(parseVersionRange(">=1.0.0 <2.0.0 <3.0.0")).toBeUndefined();
  });
});

describe("validateCatalog", () => {
  const entry = (over: Partial<RegistryEntry> = {}): RegistryEntry => ({
    kind: "skill",
    id: "ffmpeg",
    name: "FFmpeg",
    version: "1.0.0",
    description: "Video tools.",
    source: "bundled",
    dependsOn: [],
    ...over,
  });

  it("passes a consistent catalog", () => {
    const problems = validateCatalog([
      entry({ dependsOn: [{ kind: "skill", id: "whisper", version: "^1.0.0" }] }),
      entry({ id: "whisper", name: "Whisper", version: "1.2.0" }),
    ]);
    expect(problems).toEqual([]);
  });

  it("reports duplicates", () => {
    const problems = validateCatalog([entry(), entry()]);
    expect(problems.map((problem) => problem.issue)).toEqual(["duplicate"]);
  });

  it("reports a missing dependency", () => {
    const problems = validateCatalog([entry({ dependsOn: [{ kind: "skill", id: "ghost", version: "*" }] })]);
    expect(problems.map((problem) => problem.issue)).toEqual(["missing-dependency"]);
  });

  it("reports a version mismatch", () => {
    const problems = validateCatalog([
      entry({ dependsOn: [{ kind: "skill", id: "whisper", version: "^2.0.0" }] }),
      entry({ id: "whisper", name: "Whisper", version: "1.2.0" }),
    ]);
    expect(problems).toEqual([
      expect.objectContaining({ issue: "version-mismatch", detail: expect.stringContaining("2.0.0") }),
    ]);
  });

  it("reports an invalid range", () => {
    const problems = validateCatalog([entry({ dependsOn: [{ kind: "skill", id: "whisper", version: "soon" }] })]);
    expect(problems.map((problem) => problem.issue)).toEqual(["invalid-range"]);
  });
});

describe("systemVersionString", () => {
  it("maps whole-number versions to semver", () => {
    expect(systemVersionString(1)).toBe("1.0.0");
    expect(systemVersionString(3)).toBe("3.0.0");
    expect(systemVersionString(0)).toBe("1.0.0");
  });
});
