/** Per-bot scope manifests and the fail-closed verdicts the governance gate returns. */
export type GovernanceToolClass =
  | "shell"
  | "file-write"
  | "file-delete"
  | "computer-use"
  | "send"
  | "network"
  | "read"
  | "other";

export type GovernanceVerdict = "allow" | "deny" | "ask";

export type DataLabel = "public" | "internal" | "confidential";

export interface ScopeManifest {
  botId: string;
  version: 1;
  intent?: string;
  classes: Record<GovernanceToolClass, GovernanceVerdict>;
  tools?: Record<string, GovernanceVerdict>;
  labels?: Record<string, DataLabel>;
  updatedAt: string;
}

/** What the gate decided, and why: `rule` is the stable name the audit log records. */
export interface GovernanceDecision {
  verdict: GovernanceVerdict;
  rule: string;
  reason: string;
  scope: string;
}

/** A thread's declared intent plus what its scope covers; recorded at turn start. */
export interface SessionScope {
  intent?: string;
  allowConfidential?: boolean;
  /** Tool classes already approved in this task/thread; never ask again for them. */
  approvedClasses?: string[];
  updatedAt: string;
}
