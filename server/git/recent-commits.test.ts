import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { configDefinesLogAlias, recentCommits } from "./recent-commits.ts";

const made: string[] = [];
afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); });

function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), "rc-"));
  made.push(dir);
  return dir;
}

/** The tests' own git: no config from this machine, a fixed identity, no signing. */
const testEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name))), GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };
function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.email=t@example.invalid", "-c", "user.name=T", "-c", "commit.gpgsign=false",
    "-c", "init.defaultBranch=main", "-c", "core.hooksPath=/dev/null", ...args],
  { cwd, env: testEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}
function repo(name = "repo"): string {
  const dir = join(scratch(), name);
  mkdirSync(dir);
  git(dir, "init", "-q");
  writeFileSync(join(dir, "a.txt"), "one\ntwo\nthree\n");
  git(dir, "add", ".");
  git(dir, "commit", "-qm", "first");
  return dir;
}
function commit(dir: string, file: string, text: string, message: string): void {
  writeFileSync(join(dir, file), text);
  git(dir, "add", file);
  git(dir, "commit", "-qm", message);
}

describe("recentCommits", () => {
  it("lists commits newest first, with per-file added and removed lines and totals", async () => {
    const dir = repo();
    commit(dir, "a.txt", "one\ntwo\nthree\nfour\n", "add a line");
    writeFileSync(join(dir, "b.js"), `${Array.from({ length: 10 }, (_, i) => `line ${i}`).join("\n")}\n`);
    git(dir, "add", "b.js");
    git(dir, "commit", "-qm", "add b");
    const result = await recentCommits(dir);
    expect(result.state).toBe("ok");
    if (result.state !== "ok") return;
    expect(result.folder).toBe(dir);
    expect(result.commits.map((c) => c.message)).toEqual(["add b", "add a line", "first"]);
    expect(result.commits[0]).toMatchObject({
      shortHash: expect.any(String), at: expect.any(Number),
      files: [{ path: "b.js", added: 10, removed: 0 }], added: 10, removed: 0,
    });
    expect(result.commits[0]!.hash).toMatch(/^[0-9a-f]{40}$/);
    expect(result.commits[1]).toMatchObject({ files: [{ path: "a.txt", added: 1, removed: 0 }], added: 1, removed: 0 });
    expect(result.commits[2]).toMatchObject({ files: [{ path: "a.txt", added: 3, removed: 0 }], added: 3, removed: 0 });
  });

  it("counts removals and mixed changes, and lists a binary file with no line counts", async () => {
    const dir = repo();
    commit(dir, "a.txt", "one\n", "trim to one line");
    writeFileSync(join(dir, "photo.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]));
    git(dir, "add", "photo.png");
    git(dir, "commit", "-qm", "add a photo");
    const result = await recentCommits(dir);
    expect(result.state).toBe("ok");
    if (result.state !== "ok") return;
    expect(result.commits[0]).toMatchObject({ files: [{ path: "photo.png", added: 0, removed: 0 }], added: 0, removed: 0 });
    expect(result.commits[1]).toMatchObject({ files: [{ path: "a.txt", added: 0, removed: 2 }], added: 0, removed: 2 });
  });

  it("caps the list at the requested limit", async () => {
    const dir = repo();
    commit(dir, "a.txt", "one\ntwo\nthree\nfour\n", "second");
    commit(dir, "a.txt", "one\ntwo\nthree\nfour\nfive\n", "third");
    const result = await recentCommits(dir, { limit: 2 });
    expect(result.state).toBe("ok");
    if (result.state !== "ok") return;
    expect(result.commits).toHaveLength(2);
    expect(result.commits.map((c) => c.message)).toEqual(["third", "second"]);
  });

  it("answers an empty repository with no commits, and a plain folder as not a repo", async () => {
    const empty = join(scratch(), "empty");
    mkdirSync(empty);
    git(empty, "init", "-q");
    expect(await recentCommits(empty)).toEqual({ state: "ok", folder: empty, commits: [] });
    const plain = scratch();
    writeFileSync(join(plain, "notes.txt"), "x");
    expect(await recentCommits(plain)).toEqual({ state: "not-a-repo", folder: plain });
  });

  it("answers a missing folder as unknown", async () => {
    const missing = join(scratch(), "gone");
    const result = await recentCommits(missing);
    expect(result.state).toBe("unknown");
    if (result.state === "unknown") expect(result.detail).toContain("missing");
  });

  it("refuses a config listing that defines its own log command", () => {
    expect(configDefinesLogAlias("alias.log\nstatus\0core.bare\nfalse")).toBe(true);
    expect(configDefinesLogAlias("alias.st\nstatus\0core.bare\nfalse")).toBe(false);
    expect(configDefinesLogAlias("")).toBe(false);
  });
});
