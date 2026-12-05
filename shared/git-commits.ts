// GET /api/git/recent-commits: a working folder's recent commits, newest first, with per-file added and removed
// line counts. `not-a-repo` is a folder with no repository; `no-folder` is a chat with no working folder.
export interface GitCommitFile {
  path: string;
  added: number;
  removed: number;
}

export interface GitCommitSummary {
  hash: string;
  shortHash: string;
  message: string;
  /** Seconds since the epoch, as git reports it. */
  at: number;
  files: GitCommitFile[];
  added: number;
  removed: number;
}

export type RecentCommitsResponse =
  | { state: "ok"; folder: string; commits: GitCommitSummary[] }
  | { state: "not-a-repo"; folder: string }
  | { state: "no-folder" }
  | { state: "unknown"; folder: string; detail: string };
