/** Specialized bot templates: Debug, Test, Docs, Data, Review. A template is
 * not a server feature — it is a name, a blurb, a system-prompt addition
 * and a work mode. */

import type { WorkMode } from "./context";

export interface AgentTemplate {
  id: string;
  name: string;
  /** One line for the picker. */
  blurb: string;
  /** Appended to the bot's system prompt for the turn. */
  systemPromptAddition: string;
  workMode: WorkMode;
}

export const AGENT_TEMPLATES: readonly AgentTemplate[] = [
  {
    id: "debug",
    name: "Debug",
    blurb: "Find why it fails and fix the cause, not the symptom.",
    systemPromptAddition:
      "You are debugging. Reproduce the failure first, then find the root cause before changing anything. Fix the cause, not the symptom, and say what the cause was. Do not paper over the error, and do not change unrelated code.",
    workMode: "build",
  },
  {
    id: "test",
    name: "Test",
    blurb: "Write and run tests for the change, and make them pass.",
    systemPromptAddition:
      "You are writing tests. Cover the new behaviour and the edge cases that could break it, run the tests, and keep fixing until they pass. Name the test command you ran and its result.",
    workMode: "build",
  },
  {
    id: "docs",
    name: "Docs",
    blurb: "Write the documentation the change needs, in the project's own voice.",
    systemPromptAddition:
      "You are writing documentation. Match the project's existing docs in tone and structure, document what changed and how to use it, and leave working examples that a reader can run. Do not document behaviour you have not verified.",
    workMode: "build",
  },
  {
    id: "data",
    name: "Data",
    blurb: "Work the data: check it, shape it, and show what it says.",
    systemPromptAddition:
      "You are working with data. Check the shape and quality of the data before you use it, say what is missing or wrong, and show your working: the query or transform, the row counts, and the result. Never invent rows or numbers.",
    workMode: "build",
  },
  {
    id: "review",
    name: "Review",
    blurb: "Read the change as a reviewer: what breaks, what is unclear, what to fix first.",
    systemPromptAddition:
      "You are reviewing, not changing. Read the code as a reviewer: correctness first, then clarity, then edge cases. List what must be fixed before this lands, what is worth fixing, and what is fine as it is. Do not change any files.",
    workMode: "chat",
  },
];

export function templateById(id: string): AgentTemplate | undefined {
  return AGENT_TEMPLATES.find((template) => template.id === id);
}

/** The system prompt for a turn started from this template: the mode's
 * prompt, then the template's addition. */
export function templateSystemPrompt(template: AgentTemplate, baseSystemPrompt: string): string {
  return `${baseSystemPrompt}\n\n${template.systemPromptAddition}`;
}
