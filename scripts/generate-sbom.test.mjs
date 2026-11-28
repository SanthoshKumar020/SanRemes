import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { buildSbom, parseLockfilePackages, readLicense, splitPackageKey } from "./generate-sbom.mjs";

const LOCKFILE = `lockfileVersion: '9.0'

importers:
  .:
    dependencies:
      zod:
        specifier: 3.23.0
        version: 3.23.0

packages:

  'zod@3.23.0':
    resolution: {integrity: sha512-abc==}

  '@scope/pkg@1.2.3':
    resolution: {integrity: sha512-def==}

  '@scope/pkg@1.2.3(react@18.0.0)':
    resolution: {integrity: sha512-def==}

  'file:../local':
    resolution: {integrity: sha512-ghi==}

snapshots:

  'zod@3.23.0': {}
`;

describe("splitPackageKey", () => {
  it("splits scoped and plain keys, and strips peer suffixes", () => {
    expect(splitPackageKey("/@scope/pkg@1.2.3")).toEqual({ name: "@scope/pkg", version: "1.2.3" });
    expect(splitPackageKey("/zod@3.23.0")).toEqual({ name: "zod", version: "3.23.0" });
    expect(splitPackageKey("/@scope/pkg@1.2.3(react@18.0.0)")).toEqual({ name: "@scope/pkg", version: "1.2.3" });
  });

  it("rejects file and link references", () => {
    expect(splitPackageKey("/file:../local")).toBeUndefined();
    expect(splitPackageKey("/link:../other")).toBeUndefined();
    expect(splitPackageKey("/no-version")).toBeUndefined();
  });
});

describe("parseLockfilePackages", () => {
  it("reads the packages section once, deduplicated and sorted", () => {
    expect(parseLockfilePackages(LOCKFILE)).toEqual([
      { name: "@scope/pkg", version: "1.2.3" },
      { name: "zod", version: "3.23.0" },
    ]);
  });

  it("returns nothing without a packages section", () => {
    expect(parseLockfilePackages("lockfileVersion: '9.0'\n")).toEqual([]);
  });
});

describe("readLicense", () => {
  it("reads the installed license, and says unknown when absent", () => {
    const root = mkdtempSync(join(tmpdir(), "sanremes-sbom-"));
    try {
      mkdirSync(join(root, "node_modules", "zod"), { recursive: true });
      writeFileSync(join(root, "node_modules", "zod", "package.json"), JSON.stringify({ name: "zod", license: "MIT" }));
      expect(readLicense(root, "zod")).toBe("MIT");
      expect(readLicense(root, "missing-pkg")).toBe("unknown");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("reads a transitive dependency from the .pnpm store", () => {
    const root = mkdtempSync(join(tmpdir(), "sanremes-sbom-"));
    try {
      const dir = join(root, "node_modules", ".pnpm", "@scope+pkg@1.2.3", "node_modules", "@scope", "pkg");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "@scope/pkg", license: "Apache-2.0" }));
      expect(readLicense(root, "@scope/pkg", "1.2.3")).toBe("Apache-2.0");
      expect(readLicense(root, "@scope/pkg", "9.9.9")).toBe("unknown");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("buildSbom", () => {
  it("builds a deterministic CycloneDX document", () => {
    const first = buildSbom({ root: "/nonexistent", lockfileText: LOCKFILE, appName: "sanremes", appVersion: "0.1.11", timestamp: "2026-11-29T00:00:00.000Z" });
    const second = buildSbom({ root: "/nonexistent", lockfileText: LOCKFILE, appName: "sanremes", appVersion: "0.1.11", timestamp: "2026-11-29T00:00:00.000Z" });
    expect(first).toEqual(second);
    expect(first.bomFormat).toBe("CycloneDX");
    expect(first.metadata.component).toEqual(
      expect.objectContaining({ name: "sanremes", version: "0.1.11" }));
    const components = first.components;
    expect(components.map((component) => component["bom-ref"])).toEqual(["@scope/pkg@1.2.3", "zod@3.23.0"]);
    expect(components[1]).toMatchObject({ purl: "pkg:npm/zod@3.23.0", licenses: [{ license: { name: "unknown" } }] });
  });
});
