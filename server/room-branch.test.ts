import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";

import { ensureRoomBranch, RoomBranchStore, roomBranchName, type RoomBranch } from "./room-branch.ts";
import type { GitRunner } from "./parallel-sessions.ts";
import { removeTempDir } from "./testing/cleanup.ts";

const scratch: string[] = [];
afterEach(async () => {
  for (const dir of scratch.splice(0)) await removeTempDir(dir);
});

const REPO = "/home/person/work/demo";

function fakeGit(refs: Set<string>): GitRunner {
  return {
    run: async (_cwd, args) => {
      if (args[0] === "rev-parse" && args[1] === "--show-toplevel") return { code: 0, stdout: `${REPO}\n`, stderr: "" };
      if (args[0] === "rev-parse" && args[1] === "--abbrev-ref") return { code: 0, stdout: "main\n", stderr: "" };
      if (args[0] === "show-ref") return { code: refs.has(args[3]!) ? 0 : 1, stdout: "", stderr: "" };
      if (args[0] === "branch") {
        refs.add(`refs/heads/${args[1]}`);
        return { code: 0, stdout: "", stderr: "" };
      }
      return { code: 0, stdout: "", stderr: "" };
    },
  };
}

function store(): { store: RoomBranchStore; branches: () => RoomBranch | null } {
  const dataDir = mkdtempSync(join(tmpdir(), "sanremes-room-branch-"));
  scratch.push(dataDir);
  const store = new RoomBranchStore({ dataDir });
  return { store, branches: () => store.get("room-1") };
}

it("creates the room's branch at the repo's head and records it", async () => {
  const { store: branches, branches: get } = store();
  const refs = new Set(["refs/heads/main"]);
  const result = await ensureRoomBranch(branches, fakeGit(refs), { groupId: "room-1", repoDir: REPO });
  expect(result).toMatchObject({ branch: { branch: "sanremes/room/room-1", baseBranch: "main", repoDir: REPO }, created: true });
  expect(refs.has("refs/heads/sanremes/room/room-1")).toBe(true);
  expect(get()?.branch).toBe(roomBranchName("room-1"));
});

it("reuses the recorded branch without creating it again", async () => {
  const { store: branches } = store();
  const refs = new Set(["refs/heads/main"]);
  const git = fakeGit(refs);
  await ensureRoomBranch(branches, git, { groupId: "room-1", repoDir: REPO });
  const calls: string[][] = [];
  const counting: GitRunner = { run: async (cwd, args) => { calls.push(args); return git.run(cwd, args); } };
  const again = await ensureRoomBranch(branches, counting, { groupId: "room-1", repoDir: REPO });
  expect(again).toMatchObject({ created: false, branch: { branch: "sanremes/room/room-1" } });
  expect(calls).toEqual([]);
});

it("reuses a branch that already exists in the repo", async () => {
  const { store: branches } = store();
  const refs = new Set(["refs/heads/main", "refs/heads/sanremes/room/room-1"]);
  const result = await ensureRoomBranch(branches, fakeGit(refs), { groupId: "room-1", repoDir: REPO });
  expect(result).toMatchObject({ created: false, branch: { branch: "sanremes/room/room-1" } });
});

it("gives no branch when the room has no folder or the folder is not a repo", async () => {
  const { store: branches } = store();
  expect(await ensureRoomBranch(branches, fakeGit(new Set()), { groupId: "room-1", repoDir: null }))
    .toEqual({ branch: null, reason: "no-folder" });
  const notRepo: GitRunner = {
    run: async (_cwd, args) => args[0] === "rev-parse" ? { code: 128, stdout: "", stderr: "not a git repository" } : { code: 0, stdout: "", stderr: "" },
  };
  expect(await ensureRoomBranch(branches, notRepo, { groupId: "room-1", repoDir: "/home/person/plain" }))
    .toEqual({ branch: null, reason: "not-a-repo" });
  expect(branches.get("room-1")).toBeNull();
});
