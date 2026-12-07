import type { LocaleKey } from "@/locales";

/** The tool classes a bot's scope manifest governs, and the verdict each class carries. */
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

export type GovernanceDataLabel = "public" | "internal" | "confidential";

/** Why an approval card waits: the gate held the call, not a person. */
export interface GovernanceHold {
  rule: string;
  reason: string;
  scope: string;
}

export interface ScopeManifest {
  botId: string;
  version: 1;
  intent?: string;
  classes: Record<GovernanceToolClass, GovernanceVerdict>;
  tools?: Record<string, GovernanceVerdict>;
  labels?: Record<string, GovernanceDataLabel>;
  updatedAt: string;
}

export const GOVERNANCE_TOOL_CLASSES: readonly GovernanceToolClass[] = [
  "shell",
  "file-write",
  "file-delete",
  "computer-use",
  "send",
  "network",
  "read",
  "other",
];

export const GOVERNANCE_CLASS_KEY: Record<GovernanceToolClass, LocaleKey> = {
  shell: "governance.class.shell",
  "file-write": "governance.class.fileWrite",
  "file-delete": "governance.class.fileDelete",
  "computer-use": "governance.class.computerUse",
  send: "governance.class.send",
  network: "governance.class.network",
  read: "governance.class.read",
  other: "governance.class.other",
};

export const GOVERNANCE_VERDICTS: readonly GovernanceVerdict[] = ["allow", "ask", "deny"];

/** deny < ask < allow: a verdict is more permissive when it asks the person less. */
const VERDICT_RANK: Record<GovernanceVerdict, number> = { deny: 0, ask: 1, allow: 2 };

export const isMorePermissive = (from: GovernanceVerdict, to: GovernanceVerdict): boolean =>
  VERDICT_RANK[to] > VERDICT_RANK[from];

/** A bot with no saved manifest starts asking first, except reads and network, which the server's defaults allow.
 * The named allows mirror the server's default manifest: first-party coordination and proposal tools surface their
 * own confirmation, so the generic other-class ask would card every handoff and proposal with no way to stop it. */
export function defaultScopeManifest(botId: string): ScopeManifest {
  return {
    botId,
    version: 1,
    classes: {
      shell: "ask",
      "file-write": "ask",
      "file-delete": "ask",
      "computer-use": "ask",
      send: "ask",
      network: "allow",
      read: "allow",
      other: "ask",
    },
    tools: {
      coordinate_bots: "allow",
      propose_profile: "allow",
      propose_team_setup: "allow",
      propose_bot_deletion: "allow",
      create_bot: "allow",
      skill_manage: "allow",
      trigger: "allow",
      delete_trigger: "allow",
      fill_login: "deny",
      request_sign_in: "deny",
      request_credential: "deny",
    },
    updatedAt: new Date(0).toISOString(),
  };
}

export type DecisionBucket = "allowed" | "denied" | "asked";

/** The decision log's kinds, bucketed for the audit filter. An undone approval fits no bucket. */
export function decisionBucket(decision: string): DecisionBucket | undefined {
  if (decision === "auto-approved" || decision === "user-approved" || decision === "review-would-approve") return "allowed";
  if (decision === "auto-denied" || decision === "user-denied" || decision === "review-would-deny") return "denied";
  if (decision === "card-shown") return "asked";
  return undefined;
}

/** One row of GET /api/decisions, with the governance fields the gate adds when it has them. */
export interface GovernanceDecisionRow {
  at: string;
  threadId: string;
  requestId?: string;
  botId?: string;
  botName?: string;
  tool?: string;
  summary?: string;
  decision: string;
  source: string;
  rule?: string;
  intent?: string;
  model?: string;
  provider?: string;
  promptTokens?: number;
  completionTokens?: number;
  hash?: string;
  prevHash?: string;
}

export interface AuditVerifyResult {
  verified: boolean;
  entriesChecked: number;
  firstBadIndex: number | null;
}
