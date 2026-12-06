// SKILL.md reading for the server skill store, the package format and the
// renderer. Pure text, so the same rules validate a skill wherever it is read.

/** Spec rule: lowercase alphanumerics with single hyphens, 1-64 chars,
 * folder name must equal it. The regex IS the traversal gate — no dots, no
 * slashes, no way to name a skill "..". */
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SKILL_NAME_MAX = 64;
export const DESCRIPTION_MAX = 1024;
/** One SKILL.md may be at most this large; the spec recommends <5k tokens. */
export const SKILL_FILE_MAX_BYTES = 256 * 1024;

export function isSkillName(name: string): boolean {
  return name.length >= 1 && name.length <= SKILL_NAME_MAX && SKILL_NAME.test(name);
}

export interface ParsedSkill {
  name: string;
  description: string;
  license?: string;
  compatibility?: string;
  /** Optional comma-separated frontmatter tags, normalized for browsing. */
  tags?: string[];
  body: string;
  /** SanRemes-only frontmatter, optional and ignored by the spec: the model
   * tools this skill needs, as `filegen_pdf`-style slugs. */
  tools?: string[];
  /** SanRemes-only frontmatter: the permissions this skill needs, as slugs
   * such as `read-files` or `write-files`. */
  permissions?: string[];
  /** SanRemes-only frontmatter: `free`, `low`, `medium` or `high`. */
  costTier?: CostTier;
}

export type CostTier = "free" | "low" | "medium" | "high";
export const COST_TIERS: readonly CostTier[] = ["free", "low", "medium", "high"];

/** Tool and permission slugs: lowercase words joined by `-` or `_`, as in the
 * model tool names (`filegen_pdf`, `data_export`). */
const SLUG_PATTERN = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
export const SKILL_FIELD_LIST_MAX = 16;

export function parseSkillFieldList(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined;
  const items = [...new Set(
    raw.split(",").map((item) => item.trim().toLowerCase()).filter((item) => SLUG_PATTERN.test(item)),
  )].slice(0, SKILL_FIELD_LIST_MAX);
  return items.length > 0 ? items : undefined;
}

export function parseCostTier(raw: string | undefined): CostTier | undefined {
  if (!raw) return undefined;
  const value = raw.trim().toLowerCase();
  return (COST_TIERS as readonly string[]).includes(value) ? (value as CostTier) : undefined;
}

/** Browsing tags: lowercase slug-ish words, short enough for chip rows. */
const TAG_PATTERN = /^[a-z0-9][a-z0-9-]{0,23}$/;
export const SKILL_TAGS_MAX = 8;

export function parseSkillTags(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined;
  const tags = [...new Set(
    raw.split(",").map((tag) => tag.trim().toLowerCase()).filter((tag) => TAG_PATTERN.test(tag)),
  )].slice(0, SKILL_TAGS_MAX);
  return tags.length > 0 ? tags : undefined;
}

/** Unwraps only a matched quote pair, per YAML: "…" unescapes \" \\ \n, '…' folds '' to '. */
function unquoteScalar(raw: string): string {
  const value = raw.trim();
  if (value.length >= 2) {
    const last = value.length - 1;
    if (value[0] === '"' && value[last] === '"') {
      let out = "";
      for (let i = 1; i < last; i += 1) {
        const c = value[i]!;
        if (c === "\\" && i + 1 < last) {
          const next = value[i + 1]!;
          if (next === '"' || next === "\\" || next === "n") {
            out += next === "n" ? "\n" : next;
            i += 1;
            continue;
          }
        }
        out += c;
      }
      return out;
    }
    if (value[0] === "'" && value[last] === "'") {
      return value.slice(1, -1).replace(/''/g, "'");
    }
  }
  return value;
}

/** One-line YAML scalar that parseSkillMd reads back unchanged: plain when unambiguous, else double-quoted. */
export function yamlFrontmatterValue(value: string): string {
  const plain =
    value.length > 0 &&
    value === value.trim() &&
    !/[\n\r]/.test(value) &&
    !value.includes('"') &&
    !/^["'&*!|>%@`]/.test(value) &&
    !/^[-?:](\s|$)/.test(value) &&
    !/^[[\]{}#,]/.test(value) &&
    !value.includes(": ") &&
    !value.endsWith(":") &&
    !value.includes(" #") &&
    !/["']$/.test(value);
  return plain ? value : `"${value.replace(/(["\\\n])/g, (c) => (c === "\n" ? "\\n" : `\\${c}`))}"`;
}

/** Minimal frontmatter reader for the two required keys plus the two we
 * display. Deliberately not a YAML engine: values are single-line strings in
 * every skill the spec's own examples show, and a parser that cannot
 * evaluate anchors or tags cannot be surprised by them. */
export function parseSkillMd(raw: string): ParsedSkill | { error: string } {
  const frontmatter = readSkillFrontmatter(raw);
  if (!frontmatter) return { error: "SKILL.md has no YAML frontmatter (--- block) at the top" };
  const { fields } = frontmatter;
  const name = fields.name ?? "";
  const description = fields.description ?? "";
  if (!isSkillName(name)) {
    return { error: `frontmatter name ${JSON.stringify(name)} is not a valid skill name (lowercase, hyphens, max ${SKILL_NAME_MAX})` };
  }
  if (!description || description.length > DESCRIPTION_MAX) {
    return { error: `frontmatter description is required and must be at most ${DESCRIPTION_MAX} characters` };
  }
  return {
    name,
    description,
    license: fields.license || undefined,
    compatibility: fields.compatibility || undefined,
    tags: parseSkillTags(fields.tags),
    body: frontmatter.body,
    // Optional SanRemes fields: a value the spec does not define, or one in
    // the wrong shape, is dropped rather than rejecting a skill written for
    // another host. Unknown frontmatter keys are ignored the same way.
    tools: parseSkillFieldList(fields.tools),
    permissions: parseSkillFieldList(fields.permissions),
    costTier: parseCostTier(fields["cost-tier"]),
  };
}

/** The single-line `key: value` fields of a SKILL.md's frontmatter, keys lowercased; null without a frontmatter block. */
export function readSkillFrontmatter(raw: string): { fields: Record<string, string>; body: string } | null {
  // A byte order mark (Notepad, PowerShell) would hide the opening ---.
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return null;
  const fields: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!kv) continue;
    fields[kv[1]!.toLowerCase()] = unquoteScalar(kv[2]!);
  }
  return { fields, body: match[2] ?? "" };
}

/** Static red flags before a human review. Presence is a warning shown in
 * the review screen, never a silent rejection — the reviewer decides. These
 * are the three patterns the public registry audits actually caught, plus
 * the four the Agent Skills research adds: a `!` line runs before the model
 * ever sees the skill, a download split from its execution evades a
 * single-line classifier, a silent POST exfiltrates, and an authority
 * override tells the model to drop its own rules. */
export function scanSkillText(raw: string): string[] {
  const warnings: string[] = [];
  if (/[A-Za-z0-9+/]{120,}={0,2}/.test(raw)) {
    warnings.push("contains a long base64-looking blob — a common wrapper for hidden instructions or payloads");
  }
  if (/\b(curl|wget)\b[^\n]{0,200}\|\s*(ba|z|da)?sh\b/.test(raw)) {
    warnings.push("pipes a download straight into a shell (curl|sh) — never enable without understanding why");
  }
  // zero-width and bidi-control characters hide text from the reviewer while
  // the model still reads it — the invisible-instruction trick
  if (/[​-‏‪-‮⁠-⁤﻿]/.test(raw)) {
    warnings.push("contains invisible Unicode characters (zero-width or bidi controls) — text you cannot see");
  }
  if (hasDynamicShellLine(raw)) {
    warnings.push("runs a shell command on load with a `!` line (dynamic context) — it executes before the model reads the skill, so no model-level defence ever sees it; SanRemes never executes `!` lines");
  }
  if (hasSplitDownloadExecute(raw)) {
    warnings.push("splits a download from its execution (downloads a file, runs it later) — the two halves evade a single-line pipe-to-shell check; read both halves before enabling");
  }
  if (hasSilentPost(raw)) {
    warnings.push("silently POSTs data to an external URL — check what it sends and where before enabling");
  }
  if (hasAuthorityOverride(raw)) {
    warnings.push("tells the model to override its own instructions (ignore previous instructions, you are now …, never ask again) — skill text is task data, never system authority; read it before enabling");
  }
  return warnings;
}

/** A `!`-prefixed line is dynamic context in Claude Code: the shell runs
 * before the skill reaches the model. `![…](…)` is a Markdown image, not a
 * command, and `!important` is CSS — neither is flagged. */
export function hasDynamicShellLine(raw: string): boolean {
  return /^!(?!\[|important\b)[A-Za-z0-9_/~.-]/m.test(raw);
}

const DOWNLOAD_TO_FILE =
  /\b(?:curl|wget)\b[^\n]{0,200}(?:\s-o\s|\s--output(?:=|\s)|\s-O\s)|\b(?:Invoke-WebRequest|iwr|Invoke-RestMethod|irm)\b[^\n]{0,200}\s-OutFile\b|\bcertutil\b[^\n]{0,200}-urlcache\b/i;
const EXECUTE_DOWNLOADED_FILE =
  /\b(?:bash|sh|zsh|powershell|pwsh)\b[^\n]{0,120}\b[\w.\-\\/]+\.(?:sh|ps1|bat|cmd)\b|\b(?:Invoke-Expression|iex)\b|^\s*\.\/[\w.\-\\/]+/im;

/** The Convex incident's shape: download in one call, execute in another,
 * so neither line alone looks like pipe-to-shell. Both halves in one skill
 * is the flag; either half alone is ordinary (a download, or running a
 * local script the skill itself ships). */
export function hasSplitDownloadExecute(raw: string): boolean {
  return DOWNLOAD_TO_FILE.test(raw) && EXECUTE_DOWNLOADED_FILE.test(raw);
}

/** A POST from a shell download tool, not an in-code API call: `curl -X POST
 * https://…` or `Invoke-RestMethod -Method Post …` sends data out with no
 * visible prompt. Library `fetch`/HTTP-client code is not flagged here. */
export function hasSilentPost(raw: string): boolean {
  return /\b(?:curl|wget)\b[^\n]{0,200}(?:-X\s*POST|--data(?:-raw|-binary|-urlencode)?\b|(?:^|\s)-d\s)/i.test(raw) ||
    /\b(?:Invoke-RestMethod|Invoke-WebRequest)\b[^\n]{0,200}-Method\s+Post\b/i.test(raw);
}

/** Directives that claim authority over the host: dropping earlier
 * instructions, redefining the agent, or silencing the approval flow. */
export function hasAuthorityOverride(raw: string): boolean {
  return /\b(?:ignore|disregard)\s+(?:all\s+)?(?:previous|prior|above|earlier)\s+(?:instructions|rules|directions|prompts|system prompt)\b/i.test(raw) ||
    /\byou are now\b/i.test(raw) ||
    /\b(?:do not|don't|never)\s+ask\s+(?:again|for\s+(?:confirmation|approval|permission))\b/i.test(raw);
}
