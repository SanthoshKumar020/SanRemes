import { parseSkillMd } from "../shared/skill-md.ts";
import { renderSkillInstructions, type BundledSkill } from "./skill-library.ts";

/** Lean skill loading: the full text of a small core set plus whatever the turn's trigger match selects, and
 * frontmatter only (name + description) for everything else. The turn path today loads every bundled and user
 * skill into memory and injects only the trigger-matched ones; this module is the seam that stops paying the
 * full text of the unmatched rest. It is not wired into server/index.ts yet: that file is ratchet-capped, so the
 * wiring is a patch documented with the pack, not applied here. */

/** Skills whose full text is loaded on every turn. Each one gates a step of the pack's Think → Plan → Build →
 * Review → Ship loop, so the model needs its method available even when the person never says its trigger term. */
export const CORE_SKILLS: readonly string[] = [
  // Office Hours: the loop's first step; validates a raw idea before any plan or code exists.
  "office-hours",
  // Plan Review: the panel verdict a written plan needs before building starts.
  "plan-review",
  // Ship Review: the second pair of eyes a change needs before merging.
  "ship-review",
];

/** Token estimate, chars/4: the estimator the skill bench uses. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export interface LeanSkillEntry {
  id: string;
  name: string;
  description: string;
  version: string;
  /** Full SKILL.md text when the skill is core or trigger-selected; null when only the frontmatter is loaded. */
  fullText: string | null;
  core: boolean;
  selected: boolean;
  directory: string;
}

/** One entry per skill: full text for core and trigger-selected skills, frontmatter only for the rest. The
 * frontmatter is read from the SKILL.md itself; a skill whose frontmatter cannot be read falls back to its
 * manifest, which carries the same name and description. */
export function leanLoadSkills(skills: readonly BundledSkill[], selected: readonly BundledSkill[]): LeanSkillEntry[] {
  const selectedIds = new Set(selected.map((skill) => skill.manifest.id));
  return skills.map((skill) => {
    const parsed = parseSkillMd(skill.instructions);
    const core = CORE_SKILLS.includes(skill.manifest.id);
    const isSelected = selectedIds.has(skill.manifest.id);
    return {
      id: skill.manifest.id,
      name: "error" in parsed ? skill.manifest.name : parsed.name,
      description: "error" in parsed ? skill.manifest.description : parsed.description,
      version: skill.manifest.version,
      fullText: core || isSelected ? skill.instructions : null,
      core,
      selected: isSelected,
      directory: skill.directory,
    };
  });
}

/** Prompt text for lean entries: the same `<sanremes-skill>` blocks renderSkillInstructions writes for the
 * full-text entries, plus one `<sanremes-skill-index>` listing every frontmatter-only skill as `id: description`,
 * so the model can still see what exists without paying for its body. */
export function renderLeanSkillInstructions(
  entries: readonly LeanSkillEntry[],
  { includeRoot = false }: { includeRoot?: boolean } = {},
): string {
  const full = entries.filter((entry) => entry.fullText !== null);
  const index = entries.filter((entry) => entry.fullText === null);
  const blocks = full.map((entry) =>
    `\n\n<sanremes-skill id=${JSON.stringify(entry.id)} version=${JSON.stringify(entry.version)}${includeRoot ? ` root=${JSON.stringify(entry.directory)}` : ""}>\n${entry.fullText}\n</sanremes-skill>`,
  ).join("");
  if (!index.length) return blocks;
  const lines = index.map((entry) => `- ${entry.id}: ${entry.description}`).join("\n");
  return `${blocks}\n\n<sanremes-skill-index>\n${lines}\n</sanremes-skill-index>`;
}

export interface LeanLoadMeasurement {
  /** Tokens if every skill's full text were injected, rendered the way the turn path renders skills. */
  allFullTokens: number;
  /** Tokens of the lean rendering: core + selected full text, plus the frontmatter index. */
  leanTokens: number;
  /** Tokens the turn path injects today: selected full text only. */
  matchedOnlyTokens: number;
  savedVsAllFull: number;
  savedVsAllFullPct: number;
  /** Lean costs more than matched-only: the core set's full text plus the index is the price of always having
   * the pack's method and the catalogue visible. Negative when lean is cheaper. */
  addedVsMatchedOnly: number;
}

/** The token saving of lean loading for one turn, against both baselines. The budget itself stays with the
 * caller: `withinBudget` answers it for whatever budget the caller sets. */
export function measureLeanLoad(skills: readonly BundledSkill[], selected: readonly BundledSkill[]): LeanLoadMeasurement {
  const entries = leanLoadSkills(skills, selected);
  const leanTokens = estimateTokens(renderLeanSkillInstructions(entries));
  const allFullTokens = estimateTokens(renderSkillInstructions(skills));
  const matchedOnlyTokens = estimateTokens(renderSkillInstructions(selected));
  return {
    allFullTokens,
    leanTokens,
    matchedOnlyTokens,
    savedVsAllFull: allFullTokens - leanTokens,
    savedVsAllFullPct: allFullTokens ? (allFullTokens - leanTokens) / allFullTokens : 0,
    addedVsMatchedOnly: leanTokens - matchedOnlyTokens,
  };
}

export function withinBudget(tokens: number, budget: number): boolean {
  return tokens <= budget;
}
