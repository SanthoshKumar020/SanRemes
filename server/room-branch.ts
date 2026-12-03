// One git branch per room: a room working in a git repo gets its own branch, created as a ref at the
// repo's current head. Nothing is ever checked out here, so the person's working tree is untouched;
// a per-room checkout is a worktree, and that stays with parallel sessions.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

import { writeFileAtomic } from "./atomic.ts";
import type { GitRunner } from "./parallel-sessions.ts";

export const ROOM_BRANCHES_FILE = "room-branches.json";
const BRANCH_PREFIX = "sanremes/room";
const GROUP_ID = /^[\w-]{1,128}$/u;

export interface RoomBranch {
  groupId: string;
  repoDir: string;
  branch: string;
  baseBranch: string;
  createdAt: number;
}

const roomBranchSchema = z.object({
  groupId: z.string(),
  repoDir: z.string(),
  branch: z.string(),
  baseBranch: z.string(),
  createdAt: z.number(),
}).strict();
const roomBranchesFileSchema = z.object({ version: z.literal(1), branches: z.array(roomBranchSchema) }).strict();

export function roomBranchName(groupId: string): string {
  return `${BRANCH_PREFIX}/${groupId}`;
}

export class RoomBranchStore {
  private readonly file: string;
  private cache: RoomBranch[] | null = null;

  constructor(options: { dataDir: string }) {
    this.file = join(options.dataDir, ROOM_BRANCHES_FILE);
  }

  private read(): RoomBranch[] {
    if (this.cache) return this.cache;
    let branches: RoomBranch[] = [];
    if (existsSync(this.file)) {
      try {
        branches = roomBranchesFileSchema.parse(JSON.parse(readFileSync(this.file, "utf8"))).branches;
      } catch {
        console.warn("room branches: room-branches.json could not be read; past room branches are not listed");
      }
    }
    this.cache = branches;
    return branches;
  }

  private write(branches: RoomBranch[]): void {
    const parsed = roomBranchesFileSchema.parse({ version: 1, branches });
    mkdirSync(join(this.file, ".."), { recursive: true });
    writeFileAtomic(this.file, `${JSON.stringify(parsed, null, 2)}\n`);
    this.cache = parsed.branches;
  }

  get(groupId: string): RoomBranch | null {
    const branch = this.read().find((one) => one.groupId === groupId);
    return branch ? structuredClone(branch) : null;
  }

  record(branch: RoomBranch): RoomBranch {
    const branches = this.read().filter((one) => one.groupId !== branch.groupId);
    branches.push(branch);
    this.write(branches);
    return structuredClone(branch);
  }
}

export type RoomBranchResult =
  | { branch: RoomBranch; created: boolean }
  | { branch: null; reason: "no-folder" | "not-a-repo" | "no-branch" | "bad-group" | "branch-failed" };

/** Records the branch a room works on, creating it when the room's folder is a git repo. Creating a ref
 * never touches the working tree; a room with no folder, or a folder that is not a repo, gets no branch. */
export async function ensureRoomBranch(
  store: RoomBranchStore,
  git: GitRunner,
  input: { groupId: string; repoDir: string | null },
): Promise<RoomBranchResult> {
  const { groupId, repoDir } = input;
  if (!GROUP_ID.test(groupId)) return { branch: null, reason: "bad-group" };
  const recorded = store.get(groupId);
  if (recorded) return { branch: recorded, created: false };
  if (!repoDir) return { branch: null, reason: "no-folder" };
  const top = await git.run(repoDir, ["rev-parse", "--show-toplevel"]);
  if (top.code !== 0) return { branch: null, reason: "not-a-repo" };
  const current = await git.run(repoDir, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const baseBranch = current.code === 0 ? current.stdout.trim() : "";
  if (!baseBranch || baseBranch === "HEAD") return { branch: null, reason: "no-branch" };
  const branch = roomBranchName(groupId);
  const exists = await git.run(repoDir, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]);
  if (exists.code !== 0) {
    const created = await git.run(repoDir, ["branch", branch, baseBranch]);
    if (created.code !== 0) return { branch: null, reason: "branch-failed" };
  }
  return { branch: store.record({ groupId, repoDir, branch, baseBranch, createdAt: Date.now() }), created: exists.code !== 0 };
}
