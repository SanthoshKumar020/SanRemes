import type { CompanyConnectionGrant, CompanyPackId, CompanyProposal, CompanyRecord, CompanyRole, CompanyTool } from "../../shared/company.ts";

export interface CompanyPack {
  id: CompanyPackId;
  label: string;
  blurb: string;
  roles: CompanyRole[];
  tools: CompanyTool[];
  firstMilestone: string;
}

const tool = (slug: string, label: string, required: boolean): CompanyTool => ({ slug, label, required });

export const COMPANY_PACKS: readonly CompanyPack[] = [
  {
    id: "software",
    label: "Software company",
    blurb: "Ships an app, from code to release.",
    roles: [
      { role: "Coordinator", focus: "Owns the mission, splits the work, keeps the room on track." },
      { role: "Developer", focus: "Writes the code and opens pull requests." },
      { role: "QA", focus: "Tests each change and files what breaks." },
      { role: "DevOps", focus: "Ships releases and watches them stay up." },
      { role: "Designer", focus: "Designs the screens and the feel." },
    ],
    tools: [
      tool("github", "GitHub", true),
      tool("vercel", "Vercel", false),
      tool("sentry", "Sentry", false),
      tool("slack", "Slack", false),
    ],
    firstMilestone: "First working version in the room, reviewed by QA.",
  },
  {
    id: "data",
    label: "Data company",
    blurb: "Turns raw data into answers people trust.",
    roles: [
      { role: "Coordinator", focus: "Owns the mission, splits the work, keeps the room on track." },
      { role: "Data Engineer", focus: "Builds the pipelines that move and shape the data." },
      { role: "Analyst", focus: "Answers questions with the data and checks the numbers." },
      { role: "QA", focus: "Tests each pipeline and flags bad data." },
    ],
    tools: [
      tool("googlesheets", "Google Sheets", true),
      tool("bigquery", "BigQuery", false),
      tool("postgres", "Postgres", false),
      tool("dbt", "dbt", false),
      tool("metabase", "Metabase", false),
    ],
    firstMilestone: "First pipeline run with a checked dashboard.",
  },
  {
    id: "marketing",
    label: "Marketing company",
    blurb: "Gets the word out and measures what lands.",
    roles: [
      { role: "Coordinator", focus: "Owns the mission, splits the work, keeps the room on track." },
      { role: "Strategist", focus: "Plans the campaign and picks the channels." },
      { role: "Copywriter", focus: "Writes the words people read." },
      { role: "Designer", focus: "Designs the visuals for each channel." },
      { role: "Analyst", focus: "Measures what worked and reports back." },
    ],
    tools: [
      tool("notion", "Notion", true),
      tool("googleanalytics", "Google Analytics", false),
      tool("searchconsole", "Search Console", false),
      tool("linkedin", "LinkedIn", false),
      tool("canva", "Canva", false),
      tool("figma", "Figma", false),
    ],
    firstMilestone: "First campaign draft, ready to review.",
  },
  {
    id: "student",
    label: "Student",
    blurb: "Gets the study done and the application sent.",
    roles: [
      { role: "Resume Reviewer", focus: "Reviews the resume and sharpens each line." },
      { role: "Study Planner", focus: "Builds the study plan and the quizzes that check it." },
      { role: "Research Assistant", focus: "Finds the sources and sums up what matters." },
      { role: "Application Writer", focus: "Writes the cover letters and applications." },
    ],
    tools: [
      tool("googledocs", "Google Docs", true),
      tool("googledrive", "Google Drive", false),
      tool("notion", "Notion", false),
      tool("gmail", "Gmail", false),
    ],
    firstMilestone: "First resume draft reviewed and first study plan ready.",
  },
  {
    id: "small-business",
    label: "Small business",
    blurb: "Keeps the shop running, from invoices to replies.",
    roles: [
      { role: "Invoicing", focus: "Writes the invoices and chases what is owed." },
      { role: "Social Media", focus: "Writes the posts that bring customers in." },
      { role: "Bookkeeping Assistant", focus: "Keeps the books straight and the numbers checked." },
      { role: "Customer Support Writer", focus: "Answers customers clearly and kindly." },
    ],
    tools: [
      tool("stripe", "Stripe", true),
      tool("googlesheets", "Google Sheets", false),
      tool("gmail", "Gmail", false),
      tool("linkedin", "LinkedIn", false),
    ],
    firstMilestone: "First invoice sent and first week of posts ready.",
  },
];

export const companyPack = (id: CompanyPackId): CompanyPack => COMPANY_PACKS.find((pack) => pack.id === id)!;

export type CompanyToolStanding = "limited" | "experimental" | "broken";

/** Tools whose connection path is not one plain sign-in, per
 * docs/connector-matrix.md: a limited tool's real path is gated (the
 * person's own cloud project or key, a registered app, an admin's
 * approval), experimental slugs are passed to the connect flow unverified,
 * and a broken tool does not connect from SanRemes today. Experimental and
 * broken tools are never a pack's required tool; a limited tool may be
 * required, so its row is labelled safe to skip and starting with limited
 * tools stays an expected route, including on proposals saved earlier. */
const TOOL_STANDING: Readonly<Record<string, CompanyToolStanding>> = {
  sentry: "limited",
  slack: "limited",
  googlesheets: "limited",
  googledocs: "limited",
  googledrive: "limited",
  gmail: "limited",
  stripe: "limited",
  vercel: "experimental",
  bigquery: "experimental",
  postgres: "experimental",
  dbt: "experimental",
  metabase: "experimental",
  googleanalytics: "experimental",
  searchconsole: "experimental",
  linkedin: "experimental",
  canva: "experimental",
  figma: "broken",
};

export function companyToolStanding(slug: string): CompanyToolStanding | null {
  return TOOL_STANDING[slug] ?? null;
}

/** The one row label for a standing, shared by the wizard and the Overview. */
export function companyToolStandingKey(standing: CompanyToolStanding): "company.toolLimited" | "company.toolExperimental" | "company.toolBroken" {
  return standing === "limited" ? "company.toolLimited" : standing === "broken" ? "company.toolBroken" : "company.toolExperimental";
}

const PACK_KEYWORDS: Readonly<Record<CompanyPackId, readonly string[]>> = {
  software: ["app", "software", "website", "web", "code", "saas", "api", "product", "platform", "build", "program", "tool"],
  data: ["data", "pipeline", "etl", "analytics", "dashboard", "warehouse", "sql", "report", "etl", "insights", "metrics", "database"],
  marketing: ["marketing", "campaign", "content", "social", "brand", "seo", "ads", "advertis", "launch", "audience", "growth", "promo"],
  student: ["student", "study", "exam", "resume", "quiz", "research", "learn", "school", "college", "university", "homework", "course", "tutor", "class"],
  "small-business": ["invoice", "shop", "store", "small", "business", "owner", "customer", "bookkeep", "billing", "payment", "receipt", "vendor", "retail", "social"],
};

function scorePack(goal: string, id: CompanyPackId): number {
  const words = goal.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  return PACK_KEYWORDS[id].reduce((score, keyword) => score + (words.some((word) => word.startsWith(keyword)) ? 1 : 0), 0);
}

/** The starter pack whose words the goal uses most, or null when the goal
 * matches none: the person then picks one of the packs. */
export function matchPack(goal: string): CompanyPackId | null {
  let best: CompanyPackId | null = null;
  let bestScore = 0;
  for (const pack of COMPANY_PACKS) {
    const score = scorePack(goal, pack.id);
    if (score > bestScore) {
      bestScore = score;
      best = pack.id;
    }
  }
  return best;
}

/** The Coordinator's proposal from the pack and the person's goal: a mission
 * in their words, the pack's roster and tool checklist, and its first
 * milestone. Nothing starts until the person accepts it. */
export function buildProposal(goal: string, packId: CompanyPackId): CompanyProposal {
  const pack = companyPack(packId);
  return {
    mission: `Run a ${pack.label.toLowerCase()} to ${goal.trim().replace(/\.$/, "")}.`,
    roles: pack.roles.map((role) => ({ ...role })),
    tools: pack.tools.map((entry) => ({ ...entry })),
    firstMilestone: pack.firstMilestone,
  };
}

/** Which seats use each tool: a grant names only these roles, so a Designer
 * never inherits the Deploy keys and an Analyst never inherits the code. A
 * tool with no entry goes to every seat on the roster. */
const TOOL_ROLES: Readonly<Record<string, readonly string[]>> = {
  github: ["Developer", "QA", "DevOps"],
  vercel: ["Developer", "DevOps"],
  sentry: ["Developer", "QA", "DevOps"],
  figma: ["Designer"],
  bigquery: ["Data Engineer", "Analyst"],
  postgres: ["Data Engineer", "Analyst"],
  dbt: ["Data Engineer"],
  metabase: ["Analyst", "Data Engineer", "QA"],
  googlesheets: ["Analyst", "Data Engineer", "Bookkeeping Assistant", "Invoicing"],
  googleanalytics: ["Analyst", "Strategist"],
  searchconsole: ["Analyst", "Strategist"],
  linkedin: ["Strategist", "Copywriter"],
  canva: ["Designer", "Copywriter"],
  stripe: ["Invoicing", "Bookkeeping Assistant"],
};

export function toolRoles(pack: CompanyPack, slug: string): string[] {
  const named = TOOL_ROLES[slug];
  if (!named) return pack.roles.map((role) => role.role);
  return pack.roles.map((role) => role.role).filter((role) => named.includes(role));
}

/** The folder name for a company: the name lowercased to `a-z0-9` runs joined
 * by dashes, so `Acme Tools!` becomes `acme-tools`. */
export function companySlug(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return slug || "company";
}

/** Whether the pack works in a folder at all: software and data teams write
 * code and pipelines there; marketing, student and small-business teams work
 * in documents instead. */
export function workspaceFolderNeeded(packId: CompanyPackId): boolean {
  return packId === "software" || packId === "data";
}

/** The default folder a company works in, shown with `~` for the home folder:
 * `~/SanRemes/Companies/<company-id>-<slug>/`. */
export function defaultWorkspaceDisplay(companyId: string, name: string): string {
  return `~/SanRemes/Companies/${companyId}-${companySlug(name)}/`;
}

export const companyDefaultName = (goal: string, packId: CompanyPackId): string => {
  const words = goal.trim().split(/\s+/).slice(0, 4).join(" ");
  return words ? `${words} · ${companyPack(packId).label}` : companyPack(packId).label;
};

/** What a blocked bot asks in Needs you: the tool, and what it was doing. */
export const toolRequestText = (appLabel: string, purpose: string): string => `I need ${appLabel} to ${purpose}.`;

/** Whether a role may use a connection: granted, and not revoked. */
export function canRoleUseConnection(grant: CompanyConnectionGrant, role: string): boolean {
  return grant.revokedAt === undefined && grant.allowedRoles.includes(role);
}

export function activeGrants(company: Pick<CompanyRecord, "connections">): CompanyConnectionGrant[] {
  return company.connections.filter((grant) => grant.revokedAt === undefined);
}

export function grantForApp(company: Pick<CompanyRecord, "connections">, app: string): CompanyConnectionGrant | undefined {
  return company.connections.find((grant) => grant.app === app && grant.revokedAt === undefined);
}

/** Required tools are the setup checklist; optional tools stay collapsed
 * until the person asks for them, and never block starting the team. */
export function splitCompanyTools(tools: readonly CompanyTool[]): { required: CompanyTool[]; optional: CompanyTool[] } {
  return {
    required: tools.filter((entry) => entry.required),
    optional: tools.filter((entry) => !entry.required),
  };
}

/** Tool requests still waiting on the person: the company's blockers. */
export function openToolRequests(company: Pick<CompanyRecord, "toolRequests">) {
  return company.toolRequests.filter((request) => request.status === "open");
}

/** Required tools with no live grant: connected late, revoked, or skipped
 * with limited tools during setup. */
export function missingRequiredTools(company: Pick<CompanyRecord, "proposal" | "connections">): CompanyTool[] {
  return company.proposal.tools.filter((entry) => entry.required && !grantForApp(company, entry.slug));
}

/** The seat work is assigned through: the Coordinator, or the first bot. */
export function coordinatorEntry(company: Pick<CompanyRecord, "bots">): { role: string; botId: string } | undefined {
  return company.bots.find((entry) => entry.role === "Coordinator") ?? company.bots[0];
}

export type CompanyNextAction =
  | { kind: "needs-you" }
  | { kind: "finish-setup" }
  | { kind: "bind-folder" }
  | { kind: "connect-required"; tool: CompanyTool }
  | { kind: "meet-team" };

/** The one next action an overview leads with, in the order that unblocks
 * the team: answer blockers, finish setup, bind the folder, connect the
 * required tool, then meet the team and assign work. */
export function companyNextAction(
  company: Pick<CompanyRecord, "status" | "packId" | "workspaceRoot" | "proposal" | "connections" | "toolRequests">,
): CompanyNextAction {
  if (openToolRequests(company).length > 0) return { kind: "needs-you" };
  if (company.status !== "active") return { kind: "finish-setup" };
  if (workspaceFolderNeeded(company.packId) && !company.workspaceRoot) return { kind: "bind-folder" };
  const missing = missingRequiredTools(company)[0];
  if (missing) return { kind: "connect-required", tool: missing };
  return { kind: "meet-team" };
}
