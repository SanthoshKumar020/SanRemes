// GitHub, surfaced: the person's own gh CLI sign-in, their repos, and a
// repo clone for deploy-from-repo. Reads only, except the clone, which lands
// in a fresh temp folder the caller removes. The runner is injectable so
// tests never spawn gh.
import { execFile } from "node:child_process";

import type { GitHubRepo } from "../shared/integrations.ts";
import { personalGhEnv } from "./github/gh-cli.ts";

export interface GhRunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export type GhRunner = (args: readonly string[]) => Promise<GhRunResult>;

const OUTPUT_MAX = 512 * 1024;
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;

export function isRepoName(value: string): boolean {
  return REPO.test(value.trim());
}

export function defaultGhRunner(): GhRunner {
  return (args) =>
    new Promise((resolve) => {
      execFile("gh", [...args], { env: personalGhEnv(), timeout: 30_000, maxBuffer: OUTPUT_MAX, windowsHide: true, encoding: "utf8" },
        (error, stdout, stderr) => {
          const failed = error as (NodeJS.ErrnoException & { code?: number | string }) | null;
          resolve({ code: failed ? (typeof failed.code === "number" ? failed.code : 1) : 0, stdout: String(stdout ?? ""), stderr: String(stderr ?? "") });
        });
    });
}

/** The account `gh auth status` names, or null when gh is not signed in. */
export function parseGhAccount(output: string): string | null {
  const match = /Logged in to github\.com account (\S+)/.exec(output);
  return match ? match[1]! : null;
}

export interface GitHubStatus {
  signedIn: boolean;
  account: string | null;
  detail: string;
}

export class GitHubSurface {
  private readonly run: GhRunner;

  constructor(run: GhRunner = defaultGhRunner()) {
    this.run = run;
  }

  async status(): Promise<GitHubStatus> {
    const result = await this.run(["auth", "status"]);
    const account = parseGhAccount(`${result.stdout}\n${result.stderr}`);
    if (result.code !== 0 || !account) {
      return { signedIn: false, account: null, detail: "GitHub is not signed in: run `gh auth login` or paste a fine-grained PAT." };
    }
    return { signedIn: true, account, detail: `Signed in as ${account}.` };
  }

  async listRepos(limit = 50): Promise<GitHubRepo[]> {
    const result = await this.run(["repo", "list", "--limit", String(limit), "--json", "nameWithOwner,description,url,isPrivate,updatedAt"]);
    if (result.code !== 0) throw new Error("GitHub repo list failed: is gh signed in?");
    let parsed: unknown;
    try {
      parsed = JSON.parse(result.stdout) as unknown;
    } catch {
      throw new Error("GitHub answered with unreadable repo list");
    }
    if (!Array.isArray(parsed)) throw new Error("GitHub answered with unreadable repo list");
    return parsed
      .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object" && !Array.isArray(entry))
      .map((entry) => ({
        nameWithOwner: typeof entry.nameWithOwner === "string" ? entry.nameWithOwner : "",
        description: typeof entry.description === "string" ? entry.description : null,
        url: typeof entry.url === "string" ? entry.url : "",
        isPrivate: entry.isPrivate === true,
        updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : undefined,
      }))
      .filter((entry) => entry.nameWithOwner && entry.url);
  }

  /** Clones a repo shallowly into an empty folder, for deploy-from-repo. */
  async cloneRepo(repo: string, dir: string): Promise<void> {
    if (!isRepoName(repo)) throw new Error("repo must be owner/name");
    const result = await this.run(["repo", "clone", repo.trim(), dir, "--", "--depth", "1"]);
    if (result.code !== 0) throw new Error(`Could not clone ${repo.trim()}: ${result.stderr.trim().slice(0, 200) || "gh clone failed"}`);
  }
}
