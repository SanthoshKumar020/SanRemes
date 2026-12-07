// Wire types for the Integrations Hub: Vercel, GitHub, the 42-tool connect
// catalog, and Composio status. A deployment belongs to a company; the record
// itself lives on CompanyRecord (shared/company.ts).
export type ConnectLabel = "one-click" | "token" | "manual" | "paid" | "impossible";

/** One row of the connect table (research_notes/integrations-20261207 §7):
 * how a single user connects the tool, what it costs, and what works inside
 * SanRemes today. The label is the tool's own connect path, not SanRemes's. */
export interface CatalogTool {
  id: string;
  name: string;
  category: "software" | "business";
  label: ConnectLabel;
  /** How the connection is made, in one line. */
  connect: string;
  /** What it costs, in one line. */
  cost: string;
  /** The catch, in one line. */
  note: string;
  /** The steps the person takes to connect it. */
  setup: string;
  /** What SanRemes can do with it today, in one line. */
  sanremes: string;
  /** The official MCP server URL, when one exists. */
  mcpUrl?: string;
}

export interface VercelUser {
  id: string;
  username: string;
  name?: string;
  email?: string;
}

export interface VercelProject {
  id: string;
  name: string;
  framework?: string | null;
  updatedAt?: number;
}

export interface VercelDeployment {
  id: string;
  name: string;
  url: string;
  state: string;
  readyState?: string;
  projectId?: string;
  createdAt?: number;
}

export interface VercelEnvVar {
  id: string;
  key: string;
  type: string;
  target: string[];
}

export interface GitHubRepo {
  nameWithOwner: string;
  description?: string | null;
  url: string;
  isPrivate: boolean;
  updatedAt?: string;
}

export interface HubMcpServer {
  id: string;
  name: string;
  url?: string;
  auth: string;
  on: boolean;
}

/** Everything the Integrations Hub shows, with live status only where the
 * server verified it: a tool is never listed as connected unless it is. */
export interface IntegrationsHubState {
  catalog: CatalogTool[];
  counts: Record<ConnectLabel, number>;
  mcp: { local: HubMcpServer[]; remote: HubMcpServer[] };
  vercel: { connected: boolean; user?: VercelUser };
  github: { signedIn: boolean; account?: string | null };
  composio: {
    keyConfigured: boolean;
    triggers: string;
  };
  hobbyNote: string;
}

export const VERCEL_HOBBY_NOTE =
  "Vercel Hobby is non-commercial only: a site that takes payments, runs ads, or earns money needs Pro ($20/month). Hobby deploys here are for personal and preview sites.";

export const COMPOSIO_TRIGGERS_NOTE =
  "Composio polling triggers work while SanRemes is running. Push triggers need a public webhook URL, so they need the Cloudflare broker, which is not built yet: automations that must fire while the laptop is off are not available.";
