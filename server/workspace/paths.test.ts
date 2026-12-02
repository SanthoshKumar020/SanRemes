import { mkdtempSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { defaultWorkspaceRoot, ensureWorkspaceLayout, expandWorkspaceRoot, normalizeWorkspaceRoot } from "./paths.ts";

describe("workspace paths", () => {
  it("derives the default root from the company id and a slug of the name", () => {
    expect(defaultWorkspaceRoot("/home/person", "abc-123", "Acme Tools!")).toBe(
      join("/home/person", "SanRemes", "Companies", "abc-123-acme-tools"),
    );
    expect(defaultWorkspaceRoot("/home/person", "abc-123", "!!!")).toBe(
      join("/home/person", "SanRemes", "Companies", "abc-123-company"),
    );
  });

  it("expands ~ to the home folder and leaves absolute paths alone", () => {
    expect(expandWorkspaceRoot("~/SanRemes/Companies/x", "/home/person")).toBe(join("/home/person", "SanRemes", "Companies", "x"));
    expect(expandWorkspaceRoot("/tmp/work", "/home/person")).toBe(join("/tmp", "work"));
  });

  it("normalises a usable root, creating it when missing", () => {
    const home = mkdtempSync(join(tmpdir(), "sanremes-ws-home-"));
    const root = normalizeWorkspaceRoot("~/SanRemes/Companies/a-b", home);
    expect(root).toBe(join(home, "SanRemes", "Companies", "a-b"));
    expect(statSync(root).isDirectory()).toBe(true);
  });

  it("refuses relative paths, the home folder itself and the filesystem root", () => {
    const home = mkdtempSync(join(tmpdir(), "sanremes-ws-home-"));
    expect(() => normalizeWorkspaceRoot("relative/path", home)).toThrow();
    expect(() => normalizeWorkspaceRoot("~", home)).toThrow();
    expect(() => normalizeWorkspaceRoot("/", home)).toThrow();
    expect(() => normalizeWorkspaceRoot("", home)).toThrow();
  });

  it("refuses a path that is already a file", () => {
    const home = mkdtempSync(join(tmpdir(), "sanremes-ws-home-"));
    const file = join(home, "notes.txt");
    writeFileSync(file, "x");
    expect(() => normalizeWorkspaceRoot(file, home)).toThrow();
  });

  it("lays out repo, artifacts and notes", () => {
    const root = mkdtempSync(join(tmpdir(), "sanremes-ws-root-"));
    ensureWorkspaceLayout(root, { git: false });
    for (const sub of ["repo", "artifacts", "notes"]) {
      expect(() => mkdirSync(join(root, sub))).toThrow();
    }
  });

  it("survives git being absent", () => {
    const root = mkdtempSync(join(tmpdir(), "sanremes-ws-root-"));
    expect(() => ensureWorkspaceLayout(root, { git: true })).not.toThrow();
  });
});
