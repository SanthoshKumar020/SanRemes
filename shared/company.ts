// A Company's wire shape: the goal it was started from, the Coordinator's
// proposal, the room it runs in, and the connections its roles share.
// A connection is held once at company level and used by the roles the grant
// names; a bot never holds a password, it asks the person to connect the app.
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

export interface CompanyRecord {
  id: string;
  name: string;
  goal: string;
  packId: CompanyPackId;
  status: CompanyStatus;
  proposal: CompanyProposal;
  /** The folder the team works in, once bound: every bot change stays inside it. */
  workspaceRoot?: string;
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
  proposal: CompanyProposal;
}

export interface CompanyActivateBody {
  groupId: string;
  bots: Array<{ role: string; botId: string }>;
  connections?: Array<{ app: string; appLabel: string; connectionId?: string; allowedRoles: string[] }>;
}

/** Grant one proposal tool to the company after setup, e.g. a required tool
 * connected late from the overview. Roles are intersected with the roster. */
export interface CompanyConnectionGrantBody {
  app: string;
  appLabel: string;
  connectionId?: string;
  allowedRoles: string[];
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
