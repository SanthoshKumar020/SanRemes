// A Company's wire shape: the goal it was started from, the Coordinator's
// proposal, the room it runs in, and the connections its roles share.
// A connection is held once at company level and used by the roles the grant
// names; a bot never holds a password, it asks the person to connect the app.
import type { FieldPackId } from "./departments.ts";

export type { FieldPackId } from "./departments.ts";
export type CompanyPackId = "software" | "data" | "marketing" | "student" | "small-business";

export type CompanyStatus = "proposed" | "accepted" | "active";

export interface CompanyRole {
  /** The seat on the team: Coordinator, Developer, QA, … */
  role: string;
  /** What this seat owns, in one line. */
  focus: string;
}

export interface CompanyTool {
  /** The connected-apps slug (Composio toolkit), e.g. "github". */
  slug: string;
  label: string;
  required: boolean;
}

export interface CompanyProposal {
  /** The Coordinator's one-paragraph mission, from the person's goal. */
  mission: string;
  roles: CompanyRole[];
  tools: CompanyTool[];
  /** The first thing the team ships. */
  firstMilestone: string;
  /** Target date for the first milestone, when the founder set one. */
  firstGoalDueAt?: number;
}

/** One connected app the whole company shares: which roles may use it, and
 * when it was granted or revoked. Revoked grants stay listed, never reused. */
export interface CompanyConnectionGrant {
  app: string;
  appLabel: string;
  /** The connected-apps account id, when the connect flow returned one. */
  connectionId?: string;
  allowedRoles: string[];
  grantedAt: number;
  revokedAt?: number;
}

export type CompanyToolRequestStatus = "open" | "connected" | "fallback" | "skipped";

/** A bot blocked mid-work on a missing tool: it names the tool and what it
 * was trying to do, never a password. The person answers in Needs you. */
export interface CompanyToolRequest {
  id: string;
  at: number;
  app: string;
  appLabel: string;
  botId: string;
  /** What the bot was trying to do with the tool, e.g. "open the PR". */
  purpose: string;
  threadId?: string;
  status: CompanyToolRequestStatus;
  resolvedAt?: number;
}

/** One audit line for a connection's life: granted, used, revoked. `detail`
 * names the work ("Developer used GitHub to open PR #42"), never a secret. */
export interface CompanyAuditEntry {
  at: number;
  action: "grant" | "use" | "revoke";
  actor: string;
  botId?: string;
  app?: string;
  detail: string;
}

/** One live deployment the company shipped: the preview URL is real, from the
 * Vercel API, and `status` is Vercel's readyState (QUEUED, BUILDING, READY,
 * ERROR, CANCELED), refreshed on read. */
export interface CompanyDeployment {
  id: string;
  url: string;
  status: string;
  projectName: string;
  projectId?: string;
  source: "workspace" | "repo";
  repo?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CompanyRecord {
  id: string;
  name: string;
  goal: string;
  packId: CompanyPackId;
  /** The field pack the company was founded from, when one was picked first. */
  fieldPackId?: FieldPackId;
  status: CompanyStatus;
  proposal: CompanyProposal;
  /** The folder the team works in, once bound: every bot change stays inside it. */
  workspaceRoot?: string;
  /** The deployments this company shipped, newest first. */
  deployments?: CompanyDeployment[];
  /** The role bots, once the company is active. */
  bots: Array<{ role: string; botId: string }>;
  /** The room's group id, once the company is active. */
  groupId: string | null;
  connections: CompanyConnectionGrant[];
  toolRequests: CompanyToolRequest[];
  audit: CompanyAuditEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface CompanyUpdateBody {
  /** The team's working folder: an absolute path, or one starting with `~`. */
  workspaceRoot?: string;
}

export interface CompanyCreateBody {
  name?: string;
  goal: string;
  packId: CompanyPackId;
  /** Founding asks the field first; the departments then come from this pack. */
  fieldPackId?: FieldPackId;
  proposal: CompanyProposal;
}

export interface CompanyActivateBody {
  groupId: string;
  bots: Array<{ role: string; botId: string }>;
  connections?: Array<{ app: string; appLabel: string; connectionId?: string; allowedRoles: string[] }>;
}

export interface CompanyToolRequestBody {
  botId: string;
  app: string;
  appLabel?: string;
  purpose: string;
  threadId?: string;
}

export interface CompanyToolRequestResolveBody {
  decision: "connect" | "fallback" | "skip";
  connectionId?: string;
}

export interface CompanyConnectionUseBody {
  botId: string;
  app: string;
  /** What the bot did with the connection, e.g. "open PR #42". */
  detail: string;
}
