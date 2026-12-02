// A company workspace's wire shape: the bound folder's listing, one file's
// content with the hash the reviewer saw, and a staged change proposal that
// only becomes a write when the person approves its card.
export type WorkspaceEntryKind = "file" | "dir";

export interface WorkspaceEntry {
  name: string;
  rel: string;
  kind: WorkspaceEntryKind;
  size?: number;
  mtime?: number;
}

export interface WorkspaceListing {
  root: string;
  rel: string;
  entries: WorkspaceEntry[];
}

export interface WorkspaceFileContent {
  rel: string;
  content: string;
  sha256: string;
  size: number;
}

export type WorkspaceProposalStatus = "pending" | "approved" | "denied" | "expired";

export interface WorkspaceProposalFile {
  path: string;
  expectedSha256: string | null;
  newContent: string;
}

export interface WorkspaceProposalSummary {
  proposalId: string;
  requestId: string;
  status: WorkspaceProposalStatus;
  files: Array<{ path: string }>;
  createdAt: number;
  threadId: string;
}

export interface WorkspaceProposeBody {
  files: WorkspaceProposalFile[];
}
