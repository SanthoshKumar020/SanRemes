import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { resolveWorkspacePath } from "./roots.ts";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "sanremes-ws-roots-"));
  mkdirSync(join(root, "repo"));
  writeFileSync(join(root, "repo", "app.ts"), "const x = 1;\n");
  return root;
}

describe("resolveWorkspacePath", () => {
  it("resolves the root itself and files inside it", () => {
    const root = fixture();
    expect(resolveWorkspacePath(root, "")).toBe(root);
    expect(resolveWorkspacePath(root, "repo/app.ts")).toBe(join(root, "repo", "app.ts"));
    expect(resolveWorkspacePath(root, "repo/new.ts")).toBe(join(root, "repo", "new.ts"));
  });

  it("denies .. escapes, absolute paths and NUL bytes", () => {
    const root = fixture();
    expect(resolveWorkspacePath(root, "../outside.txt")).toBeNull();
    expect(resolveWorkspacePath(root, "repo/../../outside.txt")).toBeNull();
    expect(resolveWorkspacePath(root, "/etc/passwd")).toBeNull();
    expect(resolveWorkspacePath(root, "repo/app.ts\0")).toBeNull();
  });

  it("denies a link inside the root that points outside it", () => {
    const root = fixture();
    const outside = mkdtempSync(join(tmpdir(), "sanremes-ws-outside-"));
    writeFileSync(join(outside, "secret.txt"), "secret");
    symlinkSync(join(outside, "secret.txt"), join(root, "repo", "leak.txt"));
    symlinkSync(outside, join(root, "repo", "out"));
    expect(resolveWorkspacePath(root, "repo/leak.txt")).toBeNull();
    expect(resolveWorkspacePath(root, "repo/out/secret.txt")).toBeNull();
  });

  it("allows a link that stays inside the root", () => {
    const root = fixture();
    symlinkSync(join(root, "repo", "app.ts"), join(root, "repo", "alias.ts"));
    expect(resolveWorkspacePath(root, "repo/alias.ts")).toBe(join(root, "repo", "app.ts"));
  });

  it("denies everything when the root itself is gone", () => {
    expect(resolveWorkspacePath(join(tmpdir(), "sanremes-ws-no-such-root"), "a.txt")).toBeNull();
  });
});
