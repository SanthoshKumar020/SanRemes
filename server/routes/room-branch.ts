// A room's git branch over HTTP. GET /api/groups/:id/branch reads the recorded branch;
// POST creates it when the room's folder is a git repo, and records it either way.
import { z } from "zod";

import { ensureRoomBranch, RoomBranchStore, type RoomBranchResult } from "../room-branch.ts";
import { defaultGitRunner, type GitRunner } from "../parallel-sessions.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface RoomBranchRouteDeps {
  store: RoomBranchStore;
  git?: GitRunner;
  groupExists(id: string): boolean;
  /** The room's working folder, if one is set. */
  groupCwd(id: string): string | null;
}

const branchPath = /^([\w-]{1,128})\/branch$/u;
const postBody = z.object({ repoDir: z.string().max(1024).nullable().optional() }).strict();

const isJson = (req: { headers: Record<string, string | string[] | undefined> }): boolean =>
  String(req.headers["content-type"] ?? "").split(";", 1)[0]!.trim().toLowerCase() === "application/json";

function resultJson(result: RoomBranchResult): { branch: string | null; created: boolean; reason?: string } {
  return result.branch
    ? { branch: result.branch.branch, created: result.created }
    : { branch: null, created: false, reason: result.reason };
}

export function createRoomBranchRoutes(deps: RoomBranchRouteDeps): RouteHandler {
  const git = deps.git ?? defaultGitRunner;
  return async ({ req, res, path, method, json, readBody }) => {
    if (!path.startsWith("/api/groups/")) return PASS;
    const match = branchPath.exec(path.slice("/api/groups/".length));
    if (!match) return PASS;
    const groupId = match[1]!;
    if (!deps.groupExists(groupId)) return json(res, 404, { error: "No such room." });
    if (method === "GET") {
      const recorded = deps.store.get(groupId);
      return json(res, 200, recorded ? { branch: recorded.branch, created: false } : { branch: null, created: false });
    }
    if (method !== "POST") return json(res, 405, { error: "Use GET or POST." });
    if (!isJson(req)) return json(res, 415, { error: "content-type must be application/json" });
    const body = postBody.safeParse(await readBody(req, 64_000));
    if (!body.success) return json(res, 400, { error: "Send a folder path, or nothing to use the room's folder." });
    const repoDir = body.data.repoDir ?? deps.groupCwd(groupId);
    return json(res, 200, resultJson(await ensureRoomBranch(deps.store, git, { groupId, repoDir })));
  };
}
