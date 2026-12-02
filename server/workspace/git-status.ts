// A workspace folder's git state, from `git status --porcelain=v1 --branch`.
// Best-effort by design: no git, or no repo, is a plain `{ isRepo: false }`,
// never an error, so the Workspace view always renders.
import { execFile } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";

import type { WorkspaceGitStatus } from "../../shared/workspace.ts";

export interface ParsedGitBranch {
  branch: string;
  ahead: number;
  behind: number;
}

const BRANCH_LINE = /^## (?:No commits yet on )?(.+?)(?:\.\.\.[^\s\[]+)?(?: \[(.*)\])?$/;

function parseBracket(bracket: string | undefined): { ahead: number; behind: number } {
  if (!bracket) return { ahead: 0, behind: 0 };
  const ahead = bracket.match(/ahead (\d+)/);
  const behind = bracket.match(/behind (\d+)/);
  return { ahead: ahead ? Number(ahead[1]) : 0, behind: behind ? Number(behind[1]) : 0 };
}

/** The `## ` header of `git status --porcelain=v1 --branch`, or null for any
 * other line. A detached HEAD reports branch `HEAD`. */
export function parseGitStatusBranch(line: string): ParsedGitBranch | null {
  const match = line.match(BRANCH_LINE);
  if (!match) return null;
  const raw = match[1]!;
  const branch = raw === "HEAD (no branch)" ? "HEAD" : raw;
  return { branch, ...parseBracket(match[2]) };
}

function gitStatus(dir: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("git", ["status", "--porcelain=v1", "--branch"], { cwd: dir, timeout: 10_000, maxBuffer: 1024 * 1024, encoding: "utf8" },
      (error, stdout) => resolve(error ? null : stdout));
  });
}

/** The git state of one folder: null when it is not a repo or git fails. */
export async function tryGitStatus(dir: string): Promise<WorkspaceGitStatus | null> {
  const stdout = await gitStatus(dir);
  if (stdout === null) return null;
  const lines = stdout.split("\n").filter((line) => line.length > 0);
  const header = lines.find((line) => line.startsWith("## "));
  const parsed = header ? parseGitStatusBranch(header) : null;
  if (!parsed) return null;
  return {
    isRepo: true,
    branch: parsed.branch,
    dirty: lines.length > 1,
    changed: lines.length - 1,
    ahead: parsed.ahead,
    behind: parsed.behind,
  };
}

function isDir(dir: string): boolean {
  try {
    return existsSync(dir) && statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

/** The git state of a workspace root: `repo/` first, then the root itself. */
export async function readWorkspaceGitStatus(root: string): Promise<WorkspaceGitStatus> {
  for (const dir of [join(root, "repo"), root]) {
    if (!isDir(dir)) continue;
    const status = await tryGitStatus(dir);
    if (status) return status;
  }
  return { isRepo: false };
}
