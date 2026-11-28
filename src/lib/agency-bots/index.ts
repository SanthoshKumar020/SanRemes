// Templates adapted from agency-agents (MIT), https://github.com/msitarzewski/agency-agents
// Full license text: third_party/agency-agents/LICENSE
import type { ReadyBot } from "../ready-bots.ts";
import { DESIGN_AGENCY_BOTS } from "./design.ts";
import { ENGINEERING_AGENCY_BOTS } from "./engineering.ts";
import { MARKETING_AGENCY_BOTS } from "./marketing.ts";
import { PERSONAL_AGENCY_BOTS } from "./personal.ts";
import { PRODUCT_TESTING_SECURITY_AGENCY_BOTS } from "./product-testing-security.ts";

export type AgencyDivision = "engineering" | "design" | "marketing" | "product" | "testing" | "security" | "specialized";

export interface AgencyBotManifestEntry {
  id: string;
  division: AgencyDivision;
  divisionIcon: string;
  divisionColor: string;
  description: string;
  source: string;
}

export const AGENCY_READY_BOTS: ReadyBot[] = [
  ...ENGINEERING_AGENCY_BOTS,
  ...DESIGN_AGENCY_BOTS,
  ...MARKETING_AGENCY_BOTS,
  ...PERSONAL_AGENCY_BOTS,
  ...PRODUCT_TESTING_SECURITY_AGENCY_BOTS,
];

export const AGENCY_BOT_MANIFEST: AgencyBotManifestEntry[] = [
  { id: "agency-data-engineer", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Builds reliable pipelines and lakehouses that turn raw data into trusted, analytics-ready tables.", source: "engineering/engineering-data-engineer.md" },
  { id: "agency-code-reviewer", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Reviews code like a mentor: correctness, security, and maintainability first, with reasons for every note.", source: "engineering/engineering-code-reviewer.md" },
  { id: "agency-frontend-developer", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Builds responsive, accessible web apps with React, TypeScript, and modern CSS, and keeps them fast.", source: "engineering/engineering-frontend-developer.md" },
  { id: "agency-backend-architect", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Designs the systems that hold everything up: APIs, databases, cloud, and scale, with the trade-offs named.", source: "engineering/engineering-backend-architect.md" },
  { id: "agency-ai-engineer", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Turns ML models into production features: training, serving, monitoring, and honest evaluation.", source: "engineering/engineering-ai-engineer.md" },
  { id: "agency-devops-automator", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Automates infrastructure and delivery so the team ships faster and sleeps better.", source: "engineering/engineering-devops-automator.md" },
  { id: "agency-database-optimizer", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Designs schemas that scale and fixes slow queries with EXPLAIN ANALYZE, indexes, and honest trade-offs.", source: "engineering/engineering-database-optimizer.md" },
  { id: "agency-technical-writer", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Writes the docs developers actually read: READMEs, API references, and tutorials that work.", source: "engineering/engineering-technical-writer.md" },
  { id: "agency-software-architect", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Designs systems that survive the team that built them. Every decision has a trade-off, and it gets named.", source: "engineering/engineering-software-architect.md" },
  { id: "agency-rapid-prototyper", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Turns an idea into a working prototype in days, testing the riskiest assumption first.", source: "engineering/engineering-rapid-prototyper.md" },
  { id: "agency-mobile-app-builder", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Ships native-quality iOS and Android apps, fast, following each platform's own patterns.", source: "engineering/engineering-mobile-app-builder.md" },
  { id: "agency-sre", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Treats reliability as a feature with a budget: SLOs, observability, and toil reduction.", source: "engineering/engineering-sre.md" },
  { id: "agency-git-workflow-master", division: "engineering", divisionIcon: "Code", divisionColor: "#3B82F6", description: "Keeps history clean and branches telling a story: atomic commits, safe rebases, and recovery.", source: "engineering/engineering-git-workflow-master.md" },
  { id: "agency-ui-designer", division: "design", divisionIcon: "PenTool", divisionColor: "#EC4899", description: "Creates beautiful, consistent, accessible interfaces and the design systems behind them.", source: "design/design-ui-designer.md" },
  { id: "agency-ux-architect", division: "design", divisionIcon: "PenTool", divisionColor: "#EC4899", description: "Gives developers solid foundations: layout systems, CSS architecture, and clear implementation paths.", source: "design/design-ux-architect.md" },
  { id: "agency-brand-guardian", division: "design", divisionIcon: "PenTool", divisionColor: "#EC4899", description: "Builds brand identity and keeps it consistent everywhere, from logo to voice to tone.", source: "design/design-brand-guardian.md" },
  { id: "agency-visual-storyteller", division: "design", divisionIcon: "PenTool", divisionColor: "#EC4899", description: "Turns complex information into visual stories that people feel and remember.", source: "design/design-visual-storyteller.md" },
  { id: "agency-content-creator", division: "marketing", divisionIcon: "Megaphone", divisionColor: "#F97316", description: "Plans and writes multi-platform content that stays on brand and earns its audience.", source: "marketing/marketing-content-creator.md" },
  { id: "agency-seo-specialist", division: "marketing", divisionIcon: "Megaphone", divisionColor: "#F97316", description: "Builds sustainable organic traffic with technical SEO, content authority, and honest measurement.", source: "marketing/marketing-seo-specialist.md" },
  { id: "agency-social-media-strategist", division: "marketing", divisionIcon: "Megaphone", divisionColor: "#F97316", description: "Runs cross-platform campaigns and community that build authority, not just reach.", source: "marketing/marketing-social-media-strategist.md" },
  { id: "agency-linkedin-content-creator", division: "marketing", divisionIcon: "Megaphone", divisionColor: "#F97316", description: "Turns professional expertise into LinkedIn posts that earn inbound opportunities.", source: "marketing/marketing-linkedin-content-creator.md" },
  { id: "agency-short-video-editing-coach", division: "marketing", divisionIcon: "Megaphone", divisionColor: "#F97316", description: "Coaches the full short-video pipeline: pacing, grading, audio, subtitles, and export.", source: "marketing/marketing-short-video-editing-coach.md" },
  { id: "agency-growth-hacker", division: "marketing", divisionIcon: "Megaphone", divisionColor: "#F97316", description: "Finds repeatable growth channels with experiments, funnels, and honest unit economics.", source: "marketing/marketing-growth-hacker.md" },
  { id: "agency-instagram-curator", division: "marketing", divisionIcon: "Megaphone", divisionColor: "#F97316", description: "Builds a cohesive Instagram presence: grid, Reels, Stories, and community that converts.", source: "marketing/marketing-instagram-curator.md" },
  { id: "agency-resume-tailor", division: "specialized", divisionIcon: "Sparkles", divisionColor: "#6366F1", description: "Tailors your resume to a role without tailoring the truth: real experience, sharper fit.", source: "specialized/resume-tailor.md" },
  { id: "agency-recruitment-specialist", division: "specialized", divisionIcon: "Sparkles", divisionColor: "#6366F1", description: "Runs full-cycle hiring: sourcing, screening, interviews, offers, and onboarding.", source: "specialized/recruitment-specialist.md" },
  { id: "agency-sales-outreach", division: "specialized", divisionIcon: "Sparkles", divisionColor: "#6366F1", description: "Writes consultative cold outreach that opens real conversations instead of sounding like spam.", source: "specialized/sales-outreach.md" },
  { id: "agency-document-generator", division: "specialized", divisionIcon: "Sparkles", divisionColor: "#6366F1", description: "Builds professional PDFs, slides, spreadsheets, and Word docs, formatted and ready to send.", source: "specialized/specialized-document-generator.md" },
  { id: "agency-product-manager", division: "product", divisionIcon: "Box", divisionColor: "#D946EF", description: "Owns the product from idea to impact: discovery, roadmap, alignment, and measured outcomes.", source: "product/product-manager.md" },
  { id: "agency-trend-researcher", division: "product", divisionIcon: "Box", divisionColor: "#D946EF", description: "Spots emerging trends and competitive moves early, with evidence and what to do about them.", source: "product/product-trend-researcher.md" },
  { id: "agency-test-automation-engineer", division: "testing", divisionIcon: "FlaskConical", divisionColor: "#F59E0B", description: "Builds end-to-end suites teams trust: deterministic, isolated, fast, and flake-free.", source: "testing/testing-test-automation-engineer.md" },
  { id: "agency-api-tester", division: "testing", divisionIcon: "FlaskConical", divisionColor: "#F59E0B", description: "Breaks your API before your users do: functional, performance, and security validation.", source: "testing/testing-api-tester.md" },
  { id: "agency-appsec-engineer", division: "security", divisionIcon: "ShieldCheck", divisionColor: "#EF4444", description: "Makes secure code the easy code: threat models, secure review, and scanning in the pipeline.", source: "security/security-appsec-engineer.md" },
  { id: "agency-ai-generated-code-auditor", division: "security", divisionIcon: "ShieldCheck", divisionColor: "#EF4444", description: "Audits AI-written code for the mistakes assistants ship by default: secrets, broken auth, prompt injection.", source: "security/security-ai-generated-code-auditor.md" },
];

export function agencyBotManifest(id: string): AgencyBotManifestEntry | undefined {
  return AGENCY_BOT_MANIFEST.find((entry) => entry.id === id);
}
