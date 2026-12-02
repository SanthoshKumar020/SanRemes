// A company workspace's folder on disk: the default layout under
// ~/SanRemes/Companies/<company-id>-<slug>/, and the checks that keep every
// path a workspace names inside the bound root.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve, sep } from "node:path";

import { companySlug } from "../../src/lib/company.ts";

/** The default root for a company: `~/SanRemes/Companies/<id>-<slug>/`. */
export function defaultWorkspaceRoot(home: string, companyId: string, name: string): string {
  return join(home, "SanRemes", "Companies", `${companyId}-${companySlug(name)}`);
}

/** `~` expands to the home folder; anything else must already be absolute. */
export function expandWorkspaceRoot(raw: string, home: string = homedir()): string {
  const text = raw === "~" || raw.startsWith("~/") || raw.startsWith("~\\") ? home + raw.slice(1) : raw;
  return resolve(text);
}

/** A bound root, normalised: absolute, a folder (made when missing), never
 * the home folder itself or the filesystem root. */
export function normalizeWorkspaceRoot(raw: unknown, home: string = homedir()): string {
  if (typeof raw !== "string" || !raw.trim()) throw new Error("workspaceRoot must be a non-empty path");
  const root = expandWorkspaceRoot(raw.trim(), home);
  if (!isAbsolute(raw.trim()) && raw.trim() !== "~" && !raw.trim().startsWith("~/") && !raw.trim().startsWith("~\\")) {
    throw new Error("workspaceRoot must be an absolute path, or start with ~");
  }
  if (root === resolve(home) || root === resolve(sep)) throw new Error("workspaceRoot must be a folder inside the home folder, not the home folder itself");
  mkdirSync(root, { recursive: true });
  return root;
}

/** The folders a bound root holds: `repo/` for code, `artifacts/` for
 * outputs, `notes/` for plans and research. Git is best-effort: a missing
 * `git` leaves the folders usable without it. */
export function ensureWorkspaceLayout(root: string, opts: { git?: boolean } = {}): void {
  for (const sub of ["repo", "artifacts", "notes"]) mkdirSync(join(root, sub), { recursive: true });
  if (opts.git !== false) {
    try {
      execFileSync("git", ["init", "--quiet"], { cwd: join(root, "repo"), stdio: "ignore", timeout: 10_000 });
    } catch {
      // No git, or a repo already there: the folders are the workspace either way.
    }
  }
}
