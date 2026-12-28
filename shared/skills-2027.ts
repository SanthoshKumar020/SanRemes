export type SkillCategory =
  | "coding"
  | "memory"
  | "research"
  | "design"
  | "video"
  | "focus"
  | "career"
  | "writing"
  | "marketing"
  | "seo";

export interface SkillPack {
  id: string;
  name: string;
  category: SkillCategory;
  outcome: string;
  inputs: string[];
  guardrails: string[];
  approvalRequired: boolean;
}

const base = ["Never send, post, pay or delete without human approval."];

export const SKILLS_2027: SkillPack[] = [
  { id: "coding-pitfalls", name: "Coding Pitfalls Guard", category: "coding", outcome: "Catch common LLM coding mistakes before commit", inputs: ["diff", "tests"], guardrails: [...base, "Verify with tests, never claim done unverified."], approvalRequired: false },
  { id: "official-rules", name: "Official Rules Pack", category: "coding", outcome: "Project rules file the agent follows every run", inputs: ["repo rules"], guardrails: base, approvalRequired: false },
  { id: "session-memory", name: "Session Memory", category: "memory", outcome: "Remember decisions across sessions with provenance", inputs: ["decisions", "sources"], guardrails: [...base, "Never invent remembered facts."], approvalRequired: false },
  { id: "live-research", name: "Live Research Feed", category: "research", outcome: "Fresh web facts with source links", inputs: ["question"], guardrails: [...base, "Cite sources, mark stale data."], approvalRequired: false },
  { id: "codebase-skill", name: "Codebase Skill Builder", category: "coding", outcome: "Turn a codebase into a reusable agent skill", inputs: ["repo"], guardrails: base, approvalRequired: false },
  { id: "knowledge-graph", name: "Knowledge Graph", category: "research", outcome: "Map code and docs into an askable graph", inputs: ["repo", "docs"], guardrails: base, approvalRequired: false },
  { id: "prompt-security", name: "Prompt Security", category: "coding", outcome: "Block prompt injection and secret leaks", inputs: ["prompt", "tools"], guardrails: [...base, "Never print secrets."], approvalRequired: true },
  { id: "harness-pack", name: "All-in-One Harness", category: "coding", outcome: "Skills, templates and security in one setup", inputs: ["project"], guardrails: base, approvalRequired: false },
  { id: "typed-skills", name: "Typed Skills", category: "coding", outcome: "Type-safe skill templates for developers", inputs: ["types"], guardrails: base, approvalRequired: false },
  { id: "superpowers", name: "Workflow Superpowers", category: "focus", outcome: "Plan, test and review loops for hard tasks", inputs: ["goal"], guardrails: base, approvalRequired: false },
  { id: "craft-design", name: "Craft Anything Design", category: "design", outcome: "Design pages, posters and UI from a brief", inputs: ["brief"], guardrails: base, approvalRequired: true },
  { id: "diagram-design", name: "Diagram Design", category: "design", outcome: "Editorial diagrams as HTML and SVG", inputs: ["concept"], guardrails: base, approvalRequired: false },
  { id: "video-montage", name: "Video Montage", category: "video", outcome: "HTML scenes rendered to premium MP4", inputs: ["script", "scenes"], guardrails: [...base, "Label AI presenters."], approvalRequired: true },
  { id: "hyper-frames", name: "Hyper Frames", category: "video", outcome: "Frame-accurate animated explainers", inputs: ["storyboard"], guardrails: base, approvalRequired: true },
  { id: "arch-diagrams", name: "Architecture Diagrams", category: "design", outcome: "System architecture diagrams from code", inputs: ["repo"], guardrails: base, approvalRequired: false },
  { id: "design-critique", name: "Design Critique Loop", category: "design", outcome: "Relentless design improvement suggestions", inputs: ["screenshot"], guardrails: base, approvalRequired: false },
  { id: "taste-check", name: "Taste Check", category: "design", outcome: "Score design taste and fix weak spots", inputs: ["design"], guardrails: base, approvalRequired: false },
  { id: "product-demo", name: "Product Demo Stage", category: "video", outcome: "Faux product UI and cursor demo videos", inputs: ["product"], guardrails: [...base, "Never fake traction or customers."], approvalRequired: true },
  { id: "answer-first", name: "Answer First", category: "research", outcome: "Stop guessing, get the sourced answer", inputs: ["question"], guardrails: base, approvalRequired: false },
  { id: "focus-guard", name: "Focus Guard", category: "focus", outcome: "Stop getting pulled off task", inputs: ["task list"], guardrails: base, approvalRequired: false },
  { id: "close-loops", name: "Close Loops", category: "focus", outcome: "Specialized system to finish open loops", inputs: ["open items"], guardrails: base, approvalRequired: false },
  { id: "last-30-days", name: "Last 30 Days Recap", category: "memory", outcome: "Summarize what was done in 30 days", inputs: ["activity log"], guardrails: base, approvalRequired: false },
  { id: "job-search", name: "AI Job Search", category: "career", outcome: "Tailored CVs and cover letters, locally", inputs: ["JD", "resume"], guardrails: [...base, "Never invent skills or dates."], approvalRequired: true },
  { id: "prompt-master", name: "Prompt Master", category: "writing", outcome: "Write the right prompt for any AI tool", inputs: ["goal", "tool"], guardrails: base, approvalRequired: false },
  { id: "humanizer", name: "Humanizer", category: "writing", outcome: "Detect AI writing and fix it naturally", inputs: ["draft"], guardrails: base, approvalRequired: false },
  { id: "marketing-pack", name: "Marketing Skills", category: "marketing", outcome: "Go-to-market and growth playbooks", inputs: ["offer", "audience"], guardrails: [...base, "No fake testimonials."], approvalRequired: true },
  { id: "headroom", name: "Headroom Planner", category: "focus", outcome: "Capacity and workload headroom planning", inputs: ["calendar", "tasks"], guardrails: base, approvalRequired: false },
  { id: "career-ops", name: "Career Ops", category: "career", outcome: "End-to-end job hunt operations", inputs: ["applications"], guardrails: base, approvalRequired: true },
  { id: "understand-code", name: "Understand Anything", category: "research", outcome: "Turn code into a graph you can ask", inputs: ["repo"], guardrails: base, approvalRequired: false },
  { id: "seo-pack", name: "SEO Pack", category: "seo", outcome: "Technical SEO sub-skills and audits", inputs: ["site"], guardrails: base, approvalRequired: true },
];

export function routeSkill(goal: string): SkillPack {
  const g = goal.toLowerCase();
  const rules: [RegExp, string][] = [
    [/seo|ranking|search console/, "seo-pack"],
    [/resume|cv|cover letter|job apply/, "job-search"],
    [/career|interview|application track/, "career-ops"],
    [/video|reel|montage|mp4/, "video-montage"],
    [/diagram|architecture/, "arch-diagrams"],
    [/design|ui|poster|landing/, "craft-design"],
    [/marketing|growth|ads|leads/, "marketing-pack"],
    [/prompt/, "prompt-master"],
    [/human|ai writing|rewrite/, "humanizer"],
    [/memory|remember|last 30/, "session-memory"],
    [/focus|distract|finish|loops/, "close-loops"],
    [/graph|understand code|codebase/, "knowledge-graph"],
    [/security|injection|secret/, "prompt-security"],
    [/research|latest|news|fact/, "live-research"],
  ];
  for (const [re, id] of rules) {
    if (re.test(g)) return SKILLS_2027.find((s) => s.id === id)!;
  }
  return SKILLS_2027.find((s) => s.id === "superpowers")!;
}

export function buildSkillPrompt(skill: SkillPack, goal: string): string {
  return [
    `Skill: ${skill.name}`,
    `Outcome: ${skill.outcome}`,
    `Goal: ${goal}`,
    `Inputs needed: ${skill.inputs.join(", ")}`,
    `Guardrails: ${skill.guardrails.join(" ")}`,
    skill.approvalRequired
      ? "Approval: draft first, human approves before any external action."
      : "Approval: internal draft only.",
  ].join("\n");
}
