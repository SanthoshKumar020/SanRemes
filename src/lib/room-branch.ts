import { api } from "@/state/store";

export interface RoomBranchInfo {
  branch: string | null;
  created: boolean;
  reason?: string;
}

type Request = <T>(path: string, init?: RequestInit) => Promise<T>;

/** The branch a room works on, as recorded on the server. */
export async function fetchRoomBranch(groupId: string, request: Request = api): Promise<RoomBranchInfo> {
  return request<RoomBranchInfo>(`/api/groups/${encodeURIComponent(groupId)}/branch`);
}

/** Makes sure the room has its own branch, creating it when the room's folder is a git repo. */
export async function ensureRoomBranch(groupId: string, repoDir?: string | null, request: Request = api): Promise<RoomBranchInfo> {
  return request<RoomBranchInfo>(`/api/groups/${encodeURIComponent(groupId)}/branch`, {
    method: "POST",
    body: JSON.stringify(repoDir === undefined ? {} : { repoDir }),
  });
}
