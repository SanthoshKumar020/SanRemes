/** Specialized bot templates: Debug, Test, Docs, Data, Review. A template is
 * not a server feature — it is a name, a blurb, a system-prompt addition
 * and a work mode, plus a match against the desktop presets the Hub already
 * fetches (GET /hooks/api/bot-presets). Presets are installed packages, so
 * their names live on the desktop, not in this repo: a template matches by
 * name at runtime, and when nothing matches it says so and still works on
 * its own prompt and mode. */

import type { BotPreset } from "./botApi";
import type { WorkMode } from "./context";

export interface AgentTemplate {
  id: string;
  name: string;
  /** One line for the picker. */
  blurb: string;
  /** Appended to the bot's system prompt for the turn. */
  systemPromptAddition: string;
  workMode: WorkMode;
  /** Name fragments, case-insensitive, of the desktop preset this template
   * prefers. Empty when no installed preset fits the template. */
  presetMatch: readonly string[];
  /** What the picker shows when no installed preset matches. */
  presetNote: string;
}

export const AGENT_TEMPLATES: readonly AgentTemplate[] = [
  {
    id: "debug",
    name: "Debug",
    blurb: "Find why it fails and fix the cause, not the symptom.",
    systemPromptAddition:
      "You are debugging. Reproduce the failure first, then find the root cause before changing anything. Fix the cause, not the symptom, and say what the cause was. Do not paper over the error, and do not change unrelated code.",
    workMode: "build",
    presetMatch: ["debug"],
    presetNote: "No preset named like 'debug' is installed on this desktop — the template still works on its own prompt.",
  },
  {
    id: "test",
    name: "Test",
    blurb: "Write and run tests for the change, and make them pass.",
    systemPromptAddition:
      "You are writing tests. Cover the new behaviour and the edge cases that could break it, run the tests, and keep fixing until they pass. Name the test command you ran and its result.",
    workMode: "build",
    presetMatch: ["test"],
    presetNote: "No preset named like 'test' is installed on this desktop — the template still works on its own prompt.",
  },
  {
    id: "docs",
    name: "Docs",
    blurb: "Write the documentation the change needs, in the project's own voice.",
    systemPromptAddition:
      "You are writing documentation. Match the project's existing docs in tone and structure, document what changed and how to use it, and leave working examples that a reader can run. Do not document behaviour you have not verified.",
    workMode: "build",
    presetMatch: ["docs", "documentation"],
    presetNote: "No preset named like 'docs' is installed on this desktop — the template still works on its own prompt.",
  },
  {
    id: "data",
    name: "Data",
    blurb: "Work the data: check it, shape it, and show what it says.",
    systemPromptAddition:
      "You are working with data. Check the shape and quality of the data before you use it, say what is missing or wrong, and show your working: the query or transform, the row counts, and the result. Never invent rows or numbers.",
    workMode: "build",
    presetMatch: ["data"],
    presetNote: "No preset named like 'data' is installed on this desktop — the template still works on its own prompt.",
  },
  {
    id: "review",
    name: "Review",
    blurb: "Read the change as a reviewer: what breaks, what is unclear, what to fix first.",
    systemPromptAddition:
      "You are reviewing, not changing. Read the code as a reviewer: correctness first, then clarity, then edge cases. List what must be fixed before this lands, what is worth fixing, and what is fine as it is. Do not change any files.",
    workMode: "chat",
    presetMatch: ["review"],
    presetNote: "No preset named like 'review' is installed on this desktop — the template still works on its own prompt.",
  },
];

export function templateById(id: string): AgentTemplate | undefined {
  return AGENT_TEMPLATES.find((template) => template.id === id);
}

/** The first installed preset whose name has a word starting with one of
 * the template's match fragments, or null when no installed preset fits.
 * Word-based, not substring: "docs" must not match "Doctor". A template
 * with an empty presetMatch never matches: it has no preset to map to. */
export function resolveTemplatePreset(template: AgentTemplate, presets: BotPreset[]): BotPreset | null {
  if (template.presetMatch.length === 0) return null;
  const fragments = template.presetMatch.map((fragment) => fragment.toLowerCase());
  return (
    presets.find((preset) =>
      preset.name
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .some((word) => fragments.some((fragment) => word.startsWith(fragment))),
    ) ?? null
  );
}

/** The system prompt for a turn started from this template: the mode's
 * prompt, then the template's addition. */
export function templateSystemPrompt(template: AgentTemplate, baseSystemPrompt: string): string {
  return `${baseSystemPrompt}\n\n${template.systemPromptAddition}`;
}
