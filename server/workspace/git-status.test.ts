import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { parseGitStatusBranch, readWorkspaceGitStatus, tryGitStatus } from "./git-status.ts";

describe("parseGitStatusBranch", () => {
  it("parses a plain branch", () => {
    expect(parseGitStatusBranch("## main")).toEqual({ branch: "main", ahead: 0, behind: 0 });
  });

  it("parses tracking with ahead and behind", () => {
    expect(parseGitStatusBranch("## main...origin/main [ahead 1, behind 2]")).toEqual({ branch: "main", ahead: 1, behind: 2 });
    expect(parseGitStatusBranch("## main...origin/main [ahead 3]")).toEqual({ branch: "main", ahead: 3, behind: 0 });
    expect(parseGitStatusBranch("## main...origin/main [behind 2]")).toEqual({ branch: "main", ahead: 0, behind: 2 });
  });

  it("parses a gone upstream as no ahead or behind", () => {
    expect(parseGitStatusBranch("## main...origin/main [gone]")).toEqual({ branch: "main", ahead: 0, behind: 0 });
  });

  it("parses an unborn branch", () => {
    expect(parseGitStatusBranch("## No commits yet on main")).toEqual({ branch: "main", ahead: 0, behind: 0 });
  });

  it("parses a detached HEAD as HEAD", () => {
    expect(parseGitStatusBranch("## HEAD (no branch)")).toEqual({ branch: "HEAD", ahead: 0, behind: 0 });
  });

  it("returns null for non-header lines", () => {
    expect(parseGitStatusBranch(" M app.ts")).toBeNull();
    expect(parseGitStatusBranch("")).toBeNull();
    expect(parseGitStatusBranch("##")).toBeNull();
  });
});

describe("tryGitStatus and readWorkspaceGitStatus", () => {
  it("reports a clean repo, then a dirty one, against a real temp repo", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-git-status-"));
    execFileSync("git", ["init", "--quiet"], { cwd: dir });
    execFileSync("git", ["-C", dir, "config", "user.email", "test@example.com"]);
    execFileSync("git", ["-C", dir, "config", "user.name", "Test"]);
    writeFileSync(join(dir, "app.ts"), "const x = 1;\n");
    execFileSync("git", ["-C", dir, "add", "."]);
    execFileSync("git", ["-C", dir, "commit", "--quiet", "-m", "init"]);
    const clean = await tryGitStatus(dir);
    expect(clean?.isRepo).toBe(true);
    expect(clean?.branch).toMatch(/^(main|master)$/);
    expect(clean?.dirty).toBe(false);
    expect(clean?.changed).toBe(0);
    expect(clean?.ahead).toBe(0);
    expect(clean?.behind).toBe(0);
    writeFileSync(join(dir, "app.ts"), "const x = 2;\n");
    const dirty = await tryGitStatus(dir);
    expect(dirty?.isRepo).toBe(true);
    expect(dirty?.dirty).toBe(true);
    expect(dirty?.changed).toBe(1);
  });

  it("returns null for a non-repo folder", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-git-status-plain-"));
    await expect(tryGitStatus(dir)).resolves.toBeNull();
    await expect(readWorkspaceGitStatus(dir)).resolves.toEqual({ isRepo: false });
  });

  it("prefers repo/ over the root", async () => {
    const root = mkdtempSync(join(tmpdir(), "sanremes-git-status-root-"));
    mkdirSync(join(root, "repo"));
    execFileSync("git", ["init", "--quiet"], { cwd: join(root, "repo") });
    execFileSync("git", ["-C", join(root, "repo"), "config", "user.email", "test@example.com"]);
    execFileSync("git", ["-C", join(root, "repo"), "config", "user.name", "Test"]);
    const status = await readWorkspaceGitStatus(root);
    expect(status.isRepo).toBe(true);
    expect(status.branch).toMatch(/^(main|master)$/);
  });
});
