// Validator for skills in the standard SKILL.md format: one folder per skill,
// SKILL.md at its root, YAML frontmatter with `name` + `description`. Pure
// text, so the same rules validate a skill wherever it is read.

import { parseSkillMd, readSkillFrontmatter } from "./skill-md.ts";

/** Frontmatter fields only another host understands. The spec allows
 * `allowed-tools`, `compatibility`, `description`, `license`, `metadata` and
 * `name`; SanRemes additionally reads `tools`, `permissions`, `cost-tier`
 * and `tags`. A Claude-Code-only field makes the skill non-portable, so it
 * fails validation instead of being silently ignored. */
export const UNSUPPORTED_FRONTMATTER_FIELDS = ["disable-model-invocation", "context"] as const;

/** The Agent Skills spec asks for SKILL.md under ~500 lines; detail lives in
 * `references/`, runnable work in `scripts/`, templates in `assets/`. */
export const SKILL_MD_MAX_LINES = 500;
/** A description is the trigger: what the skill does and when to use it. A
 * trigger that short cannot say both. */
export const SKILL_DESCRIPTION_MIN_CHARS = 40;
/** Two skills whose trigger clauses share at least this much are flagged as
 * overlapping; the reviewer picks which one owns the trigger. */
export const TRIGGER_OVERLAP_MIN = 0.5;

export interface SkillValidationIssue {
  code: string;
  message: string;
}

export function skillLineCount(raw: string): number {
  if (!raw) return 0;
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines.length;
}

/** The checks on one SKILL.md's text. `folderName` is the folder it was read
 * from, when known: the spec requires it to equal the frontmatter name. */
export function validateSkillMd(raw: string, folderName?: string): SkillValidationIssue[] {
  const issues: SkillValidationIssue[] = [];
  if (!raw.trim()) return [{ code: "empty-skill", message: "SKILL.md is empty." }];
  const parsed = parseSkillMd(raw);
  if ("error" in parsed) {
    const code = parsed.error.includes("no YAML frontmatter") ? "missing-frontmatter" : "invalid-frontmatter";
    issues.push({ code, message: parsed.error });
    return issues;
  }
  if (folderName !== undefined && folderName !== parsed.name) {
    issues.push({ code: "name-folder-mismatch", message: `frontmatter name ${JSON.stringify(parsed.name)} does not match its folder ${JSON.stringify(folderName)}.` });
  }
  const frontmatter = readSkillFrontmatter(raw);
  for (const field of UNSUPPORTED_FRONTMATTER_FIELDS) {
    if (frontmatter && field in frontmatter.fields) {
      issues.push({
        code: "unsupported-frontmatter-field",
        message: `frontmatter field ${JSON.stringify(field)} is Claude-Code-only and rejected by the spec validator; keep SanRemes-only behaviour in manifest.json or metadata: instead.`,
      });
    }
  }
  if (parsed.description.length < SKILL_DESCRIPTION_MIN_CHARS) {
    issues.push({
      code: "description-too-short",
      message: `description is ${parsed.description.length} characters; a trigger needs at least ${SKILL_DESCRIPTION_MIN_CHARS} to say what the skill does and when to use it.`,
    });
  }
  if (!/\bwhen\b/i.test(parsed.description)) {
    issues.push({ code: "description-no-trigger", message: "description never says when to use the skill: add a \"when …\" clause." });
  }
  const lines = skillLineCount(raw);
  if (lines > SKILL_MD_MAX_LINES) {
    issues.push({
      code: "skill-too-long",
      message: `SKILL.md is ${lines} lines; keep it under ${SKILL_MD_MAX_LINES} and move detail into references/, runnable work into scripts/ and templates into assets/.`,
    });
  }
  return issues;
}

/** Words every description repeats ("the person asks for a …") carry no
 * trigger meaning, so overlap is measured on the rest. */
const TRIGGER_STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "into", "when", "that", "this", "their", "they", "them",
  "can", "you", "your", "its", "use", "using", "used", "person", "asks", "ask", "want", "wants",
  "file", "document", "real", "build", "make", "create",
]);

function triggerWords(description: string): Set<string> {
  const clause = description.split(/\bwhen\b/i).slice(1).join(" ");
  const words = new Set<string>();
  for (const word of clause.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? []) {
    if (word.length > 2 && !TRIGGER_STOPWORDS.has(word)) words.add(word);
  }
  return words;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size && !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / (a.size + b.size - shared);
}

export interface TriggerOverlap {
  a: string;
  b: string;
  similarity: number;
}

/** Every pair of installed skills whose trigger clauses overlap enough that
 * the model cannot tell which one a task belongs to. */
export function findTriggerOverlaps(skills: readonly { name: string; description: string }[]): TriggerOverlap[] {
  const overlaps: TriggerOverlap[] = [];
  const triggers = skills.map((skill) => ({ name: skill.name, words: triggerWords(skill.description) }));
  for (let i = 0; i < triggers.length; i += 1) {
    for (let j = i + 1; j < triggers.length; j += 1) {
      const similarity = jaccard(triggers[i]!.words, triggers[j]!.words);
      if (similarity >= TRIGGER_OVERLAP_MIN) {
        overlaps.push({ a: triggers[i]!.name, b: triggers[j]!.name, similarity: Math.round(similarity * 100) / 100 });
      }
    }
  }
  return overlaps;
}

/** One skill's own checks plus the overlaps across the whole installed set. */
export function validateInstalledSkills(skills: readonly { name: string; raw: string }[]): Array<SkillValidationIssue & { skill: string }> {
  const issues: Array<SkillValidationIssue & { skill: string }> = [];
  const parsed: Array<{ name: string; description: string }> = [];
  for (const skill of skills) {
    for (const issue of validateSkillMd(skill.raw, skill.name)) issues.push({ ...issue, skill: skill.name });
    const result = parseSkillMd(skill.raw);
    if (!("error" in result)) parsed.push({ name: skill.name, description: result.description });
  }
  for (const overlap of findTriggerOverlaps(parsed)) {
    issues.push({
      skill: `${overlap.a} / ${overlap.b}`,
      code: "trigger-overlap",
      message: `${overlap.a} and ${overlap.b} trigger on the same words (similarity ${overlap.similarity}); give one of them a narrower "when" clause.`,
    });
  }
  return issues;
}
