import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMemoryBridge } from "./memory-bridge.ts";

let dir = "";
let bridge: ReturnType<typeof createMemoryBridge>;
let folderId = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "bridge-test-"));
  mkdirSync(join(dir, "notes"), { recursive: true });
  writeFileSync(join(dir, "notes", "onboarding.md"), "# Onboarding\nThe deploy runs on Fridays.\nAsk Priya about access.\n");
  writeFileSync(join(dir, "notes", "runbook.md"), "# Runbook\nDeploy steps:\n1. Check the dashboard.\n2. Deploy on Fridays.\n");
  writeFileSync(join(dir, "secret.txt"), "not markdown, never indexed");
  bridge = createMemoryBridge();
  const folder = bridge.approveFolder(join(dir, "notes"));
  expect(folder).not.toBeNull();
  folderId = folder!.id;
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("memory-bridge", () => {
  it("searches approved Markdown notes and returns file, line and snippet", () => {
    const matches = bridge.search(folderId, "deploy fridays");
    expect(matches).toHaveLength(2);
    expect(matches[0]).toEqual({ file: "onboarding.md", line: 2, snippet: "The deploy runs on Fridays." });
    expect(matches[1]?.file).toBe("runbook.md");
  });

  it("reads a note by relative path", () => {
    expect(bridge.read(folderId, "runbook.md")).toContain("# Runbook");
  });

  it("reads nothing before approval, and nothing after revocation", () => {
    const fresh = createMemoryBridge();
    expect(fresh.search(folderId, "deploy")).toEqual([]);
    expect(fresh.read(folderId, "runbook.md")).toBeNull();
    expect(bridge.revokeFolder(folderId)).toBe(true);
    expect(bridge.search(folderId, "deploy")).toEqual([]);
    expect(bridge.read(folderId, "runbook.md")).toBeNull();
    expect(bridge.isApproved(folderId)).toBe(false);
  });

  it("refuses to approve a file or a missing path", () => {
    expect(bridge.approveFolder(join(dir, "notes", "onboarding.md"))).toBeNull();
    expect(bridge.approveFolder(join(dir, "no-such-dir"))).toBeNull();
  });

  it("refuses path traversal out of the approved folder", () => {
    expect(bridge.read(folderId, "../secret.txt")).toBeNull();
    expect(bridge.read(folderId, "../../etc/passwd")).toBeNull();
    expect(bridge.read(folderId, "/etc/passwd")).toBeNull();
  });

  it("refuses non-Markdown reads", () => {
    expect(bridge.read(folderId, "secret.txt")).toBeNull();
  });

  it("refuses a symlink that escapes the approved folder", () => {
    symlinkSync(join(dir, "secret.txt"), join(dir, "notes", "escape.md"));
    expect(bridge.read(folderId, "escape.md")).toBeNull();
    expect(bridge.search(folderId, "not markdown")).toEqual([]);
  });

  it("never writes to the folder: no new files, no changed contents", () => {
    const before = readdirSync(join(dir, "notes")).sort();
    const contentsBefore = before.map((name) => readFileSync(join(dir, "notes", name), "utf8"));
    bridge.search(folderId, "deploy");
    bridge.read(folderId, "runbook.md");
    expect(readdirSync(join(dir, "notes")).sort()).toEqual(before);
    expect(before.map((name) => readFileSync(join(dir, "notes", name), "utf8"))).toEqual(contentsBefore);
  });
});
