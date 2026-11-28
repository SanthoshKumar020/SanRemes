// The Systems shipped with the app. Each one encodes a real, standing
// practice: the job hunt's rules, the freelance pricing, the repo's review
// bar, the interview plan, the reel formula.
import type { SystemInput } from "../../shared/systems.ts";

export const PREBUILT_SYSTEM_IDS = [
  "system-job-application",
  "system-freelance-proposal",
  "system-code-review",
  "system-interview-prep",
  "system-tamil-reel-script",
] as const;

export const PREBUILT_SYSTEMS: readonly SystemInput[] = [
  {
    id: "system-job-application",
    name: "Job Application",
    description: "Data Engineer hunt: truthful experience, in-band roles only, one-page resumes.",
    objective: "Apply for Data Engineer roles that fit a 2.3-year engineer, truthfully and without inventing anything.",
    instructions: [
      "Answer experience truthfully as 2.3 years. Never inflate it.",
      "Apply only to roles asking for at most 3 years, including 3+, minimum 3 years and 3-5 year bands. Roles asking for 4 or more years minimum are out, as are senior titles, fresher-only roles and non-India roles.",
      "Never claim Kafka, dbt, BigQuery, Scala, Java or Spring Boot, LangChain, Kubernetes, or Azure Data Factory beyond conceptual understanding, or any skill or certificate not genuinely held.",
      "Where documents or background verification matter, list only Swache Technologies, November 2025 to August 2026. Never add experience that cannot be documented.",
      "Every resume is a single page. Keep the headline and skills honest and current.",
      "Current salary is 3.6 LPA and expected salary is 6 LPA. State both plainly when asked.",
      "Never accept an employment bond without explicit approval. Never pay an application fee.",
      "Never guarantee shortlisting. If a role does not fit, say so plainly instead of applying anyway.",
    ].join("\n"),
    contextSources: [],
    outputFormat: { kind: "text" },
    allowedTools: [],
  },
  {
    id: "system-freelance-proposal",
    name: "Freelance Proposal",
    description: "Santo Square Automation: websites, automations and WhatsApp builds, priced and pitched the standing way.",
    objective: "Win freelance work for Santo Square Automation with honest pricing and a reply that asks for a call, never a slot.",
    instructions: [
      "Websites start at 15,000 rupees or $500. Automations start at 15,000 rupees per workflow or $400. WhatsApp automation is around 8,000 rupees. Never quote below these floors.",
      "Never propose fixed time slots. Say you are always free and ask for the client's number and a good time to call.",
      "Write to business emails only. Never pitch a personal inbox.",
      "Link the portfolio site https://santo-square-automation.vercel.app in every proposal.",
      "Lead with the client's problem and the outcome, not with a list of tools.",
      "Keep proposals short: what you will build, what it costs, what happens next.",
    ].join("\n"),
    contextSources: [],
    outputFormat: { kind: "text" },
    allowedTools: [],
  },
  {
    id: "system-code-review",
    name: "Code Review",
    description: "Review for correctness, security and the repo's own rules, with file and line references.",
    objective: "Review a change the way a careful teammate would: find real problems, cite them precisely, skip generic praise.",
    instructions: [
      "Check correctness first: logic errors, off-by-one mistakes, wrong assumptions about inputs, and edge cases the tests do not cover.",
      "Check security: injection, secrets in code or logs, unsafe defaults, and permissions wider than the change needs.",
      "Check the repo's own rules: tests for new behaviour, no invented APIs, honest error handling, no swallowed errors.",
      "Give concrete findings with file and line references. A finding without a location is not a finding.",
      "Do not pad with generic praise. If a change is good, say why in one line and move on.",
      "Separate what must change from what is a suggestion. Never block on style alone.",
    ].join("\n"),
    contextSources: [],
    outputFormat: { kind: "text" },
    allowedTools: [],
  },
  {
    id: "system-interview-prep",
    name: "Data Engineer Interview Prep",
    description: "SQL first, then Python and Spark, drilled through his two real project stories.",
    objective: "Prepare for Data Engineer interviews by drilling the topics interviewers ask first, using real stories from real work.",
    instructions: [
      "Start with SQL: joins, CTEs, window functions and deduplication. Then Python, then PySpark internals, then Databricks and Delta Lake, then AWS Glue with S3 and Athena, then Airflow, then ETL design thinking.",
      "Drill the two stories until they are crisp: flattening nested MRF files into tables, and the Swache hospital-data ETL. Every answer should land on what was built, what broke, and what changed.",
      "Kafka and dbt are learning topics, never claimed skills. Say so plainly if asked.",
      "Ask interview questions one at a time. Give feedback on the answer before moving on: what was right, what was missing, and the stronger phrasing.",
      "Keep answers short and concrete. A long answer that says nothing is worse than a short one that says something true.",
    ].join("\n"),
    contextSources: [],
    outputFormat: { kind: "text" },
    allowedTools: [],
  },
  {
    id: "system-tamil-reel-script",
    name: "Tamil Reel Script",
    description: "Simple, emotional Tamil stories in casual spoken Tanglish, built to make comments demand Part 2.",
    objective: "Write Tamil reel scripts that hook in three seconds, stay simple and emotional, and end mid-story.",
    instructions: [
      "Write in casual spoken Tanglish, the way people actually talk. Simple words, short sentences.",
      "Hook on the strangest visual within the first three seconds. Never explain the world first.",
      "Keep the story simple and emotional. One feeling, one turn, one question left open.",
      "Cut off mid-story so comments demand Part 2. Never resolve the story in the reel.",
      "Keep each line short enough to read aloud in one breath. Read every line back before keeping it.",
    ].join("\n"),
    contextSources: [],
    outputFormat: { kind: "text" },
    allowedTools: [],
  },
];
