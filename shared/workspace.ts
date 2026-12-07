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

/** A workspace folder's git state, from `git status --porcelain=v1 --branch`. */
export interface WorkspaceGitStatus {
  isRepo: boolean;
  branch?: string;
  dirty?: boolean;
  changed?: number;
  ahead?: number;
  behind?: number;
}

/** One command run in a workspace: timeout-bounded, output capped. */
export interface WorkspaceCommandResult {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  truncated: boolean;
  durationMs: number;
}

/** One chunk of a live terminal session's output, in arrival order. */
export interface WorkspaceTerminalChunk {
  seq: number;
  text: string;
  stream: "stdout" | "stderr";
}

/** A live terminal session: one persistent shell in the workspace folder. */
export interface WorkspaceTerminalSession {
  sessionId: string;
  companyId: string;
  cwd: string;
  running: boolean;
  exitCode: number | null;
}

/** Terminal output since a sequence number, for polling. */
export interface WorkspaceTerminalOutput {
  sessionId: string;
  running: boolean;
  cwd: string;
  exitCode: number | null;
  chunks: WorkspaceTerminalChunk[];
  nextSeq: number;
}

/** A test run: the detected command plus its result, or why none was found. */
export interface WorkspaceTestRun {
  command: string | null;
  result: WorkspaceCommandResult | null;
}

/** One recorded workspace event: a real view, proposal, decision, run or
 * comment, never invented liveness. */
export type WorkspaceActivityAction = "viewed" | "opened-proposal" | "proposed" | "decided" | "ran-tests" | "ran-command" | "commented";

export interface WorkspaceActivityEvent {
  id: string;
  at: number;
  actor: string;
  action: WorkspaceActivityAction;
  detail: string;
}

/** A comment on one diff line of one proposed file. */
export interface WorkspaceComment {
  id: string;
  proposalId: string;
  path: string;
  line: number;
  author: string;
  text: string;
  createdAt: number;
}

export interface WorkspaceCommentBody {
  proposalId: string;
  path: string;
  line: number;
  text: string;
}
