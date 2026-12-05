// A working folder's recent commits, read-only: `git log --numstat`, newest first, with per-file added and
// removed line counts. Same guards as working-copy-state.ts for a bot-made repository: a stripped
// environment, no pager, no hooks, no optional locks, and every filter, textconv and merge driver the
// repository's config names blanked before the log runs. A repository that defines its own `log`
// command is refused: the command line cannot override an alias, so the log would run the alias.
import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { OWN_GROUP, stopGroup } from "../group-exec.ts";
import type { GitCommitSummary, RecentCommitsResponse } from "../../shared/git-commits.ts";
import { driverOverrides, gitEnvironment, gitIsRecentEnough } from "./working-copy-state.ts";

export type RecentCommitsOptions = {
  limit?: number;
  /** One deadline across every git call. */
  timeoutMs?: number;
  /** The git command line prefix; tests swap in a stand-in. */
  git?: readonly string[];
};

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_LOG_BYTES = 1024 * 1024;

const STATIC_OVERRIDES = [
  "core.fsmonitor=false", "core.hooksPath=/dev/null", "core.pager=cat", "credential.helper=",
  "log.showSignature=false", "protocol.allow=never", "submodule.recurse=false", "gc.auto=0",
];

/** True when a `git config --list -z` listing defines an alias for the `log` command. */
export function configDefinesLogAlias(listing: string): boolean {
  return listing.split("\0").some((entry) => entry.split("\n", 1)[0]?.toLowerCase() === "alias.log");
}

type RunResult = { code: number; stdout: string; stderr: string };

async function runGit(
  command: string, prefix: readonly string[], cwd: string, args: string[], env: NodeJS.ProcessEnv, deadline: number,
): Promise<RunResult> {
  const left = deadline - Date.now();
  if (left <= 0) throw new Error("git did not answer in time");
  return new Promise((done, fail) => {
    const full = [...prefix, "--no-pager", "--no-optional-locks", ...STATIC_OVERRIDES.flatMap((setting) => ["-c", setting]), ...args];
    const child = spawn(command, full, { cwd, env, stdio: ["ignore", "pipe", "pipe"], ...OWN_GROUP });
    let stdout = "", stderr = "", truncated = false, settled = false;
    const settle = (fn: () => void) => { if (!settled) { settled = true; clearTimeout(timer); fn(); } };
    const timer = setTimeout(() => { stopGroup(child, 0); settle(() => fail(new Error("git did not answer in time"))); }, left);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      if (stdout.length > MAX_LOG_BYTES && !truncated) {
        truncated = true;
        stopGroup(child, 0);
        settle(() => done({ code: 0, stdout, stderr }));
      }
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { if (stderr.length < 4_000) stderr += chunk; });
    child.once("error", (error) => settle(() => fail(new Error(`git could not run: ${error.message}`))));
    child.once("close", (code, signal) => settle(() => done({ code: code ?? -1, stdout, stderr: signal ? `signal ${signal}` : stderr })));
  });
}

function parseLog(stdout: string): GitCommitSummary[] {
  const commits: GitCommitSummary[] = [];
  for (const chunk of stdout.split("\x1e")) {
    const lines = chunk.split("\n");
    const head = lines[0]?.split("\x1f") ?? [];
    if (head.length < 4 || !head[0] || !head[1] || Number.isNaN(Number(head[2]))) continue;
    const [hash, shortHash, at, ...message] = head as [string, string, string, ...string[]];
    const files: GitCommitSummary["files"] = [];
    for (const line of lines.slice(1)) {
      if (!line) continue;
      const parts = line.split("\t");
      if (parts.length < 3) continue;
      const added = parts[0] === "-" ? 0 : Number(parts[0]);
      const removed = parts[1] === "-" ? 0 : Number(parts[1]);
      if (Number.isNaN(added) || Number.isNaN(removed)) continue;
      files.push({ path: parts.slice(2).join("\t"), added, removed });
    }
    commits.push({
      hash, shortHash, message: message.join("\x1f"), at: Number(at), files,
      added: files.reduce((sum, file) => sum + file.added, 0),
      removed: files.reduce((sum, file) => sum + file.removed, 0),
    });
  }
  return commits;
}

/** Recent commits in `folder`, newest first. Never throws; a folder with no repository, a missing folder,
 * a refused alias and any git failure are answered in the result. */
export async function recentCommits(folder: string, options: RecentCommitsOptions = {}): Promise<RecentCommitsResponse> {
  try {
    if (!existsSync(folder) || !statSync(folder).isDirectory()) return { state: "unknown", folder, detail: "the folder is missing" };
    const limit = Math.max(1, Math.min(options.limit ?? DEFAULT_LIMIT, MAX_LIMIT));
    const deadline = Date.now() + (options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const [command, ...prefix] = options.git ?? ["git"];
    const base = gitEnvironment(folder);
    const version = await runGit(command, prefix, folder, ["version"], base, deadline);
    if (version.code !== 0 || !gitIsRecentEnough(version.stdout)) return { state: "unknown", folder, detail: "git is older than 2.36" };
    const listing = await runGit(command, prefix, folder, ["config", "--list", "-z"], base, deadline);
    if (listing.code !== 0) return { state: "unknown", folder, detail: "the repository's config could not be read" };
    if (configDefinesLogAlias(listing.stdout)) return { state: "unknown", folder, detail: "the repository defines its own log command" };
    const env = { ...base, ...driverOverrides(listing.stdout) };
    const log = await runGit(command, prefix, folder,
      ["log", "--numstat", "--format=%x1e%H%x1f%h%x1f%at%x1f%s", "-n", String(limit)], env, deadline);
    if (log.code === 0) return { state: "ok", folder, commits: parseLog(log.stdout) };
    const last = log.stderr.trim().split("\n").at(-1) ?? "";
    if (/not a git repository/i.test(log.stderr)) return { state: "not-a-repo", folder };
    if (/does not have any commits yet/i.test(log.stderr)) return { state: "ok", folder, commits: [] };
    return { state: "unknown", folder, detail: last || `git log failed (exit ${log.code})` };
  } catch (error) {
    return { state: "unknown", folder, detail: error instanceof Error ? error.message : String(error) };
  }
}
