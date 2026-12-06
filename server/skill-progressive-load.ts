// Three-level SKILL.md loader (Agent Skills spec, progressive disclosure).
//
// 1. Discovery: scan skill folders and read frontmatter metadata only —
//    name + description, about 100 tokens per skill. The body is never
//    read, retained, or sent at this level; the frontmatter is read from
//    the first 8 KB of SKILL.md, so a long body costs nothing here.
// 2. Activation: on a trigger match (or an explicit /name), load that
//    skill's body, under a token budget. A body is in context only when
//    its trigger matched.
// 3. On demand: scripts/, references/ and assets/ load only when the body
//    points at them, one level deep, through loadSkillResource.
//
// Security, enforced here and nowhere else by accident: nothing in this
// module executes anything. `!` dynamic-context lines are never run —
// the loader has no shell path at all — and a skill whose body trips the
// static scan (scanSkillText) is not auto-activated until a human has
// approved it. A skill's declared tools are checked against the host's
// allow-list at activation; a tool the host does not offer blocks the
// skill instead of failing mid-turn.
//
// Precedence on a name clash follows mergeSkills in skill-library.ts:
// the bundled skill wins over a user skill of the same name. That is
// pinned by skill-library.test.ts; if the project ever wants the user
// directory to win, change both places together.
import { existsSync, openSync, readFileSync, readSync, closeSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { parseCostTier, readSkillFrontmatter, scanSkillText, SKILL_FILE_MAX_BYTES, type ParsedSkill } from "../shared/skill-md.ts";
import { SKILL_MD_MAX_LINES } from "../shared/skill-validate.ts";
import { estimateTokens } from "./skill-lean-load.ts";
import type { BundledSkill } from "./skill-library.ts";

/** A SKILL.md body may be at most this large in context (spec: <5,000 tokens). */
export const SKILL_BODY_MAX_TOKENS = 5000;
/** The whole activation — every body loaded for one turn — stays under this. */
export const DEFAULT_ACTIVATION_TOKEN_BUDGET = 20000;
/** The frontmatter lives at the top of SKILL.md; this is all discovery reads. */
export const FRONTMATTER_READ_BYTES = 8192;
/** One level deep only: `scripts/`, `references/` or `assets/` plus a file name. */
const RESOURCE_PATH = /^(?:scripts|references|assets)\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

export interface SkillMetadata {
  id: string;
  name: string;
  description: string;
  version: string;
  directory: string;
  source: "bundled" | "user";
  defaultEnabled: boolean;
  triggerTerms: string[];
  requiredCapabilities: string[];
  /** The model tools this skill declares, from frontmatter `tools:`; undefined when it declares none. */
  tools?: string[];
  costTier?: ParsedSkill["costTier"];
  /** Chars/4 estimate of the `id: description` index line. */
  metadataTokens: number;
  /** Byte size of the SKILL.md body when already in memory; the budget
   * estimate uses it instead of reading the file size from disk. */
  bodyBytes?: number;
}

export interface SkillDiscovery {
  skills: SkillMetadata[];
  skipped: Array<{ id: string; reason: string }>;
}

function metadataTokens(id: string, description: string): number {
  return estimateTokens(`${id}: ${description}`);
}

/** The frontmatter block from the head of a SKILL.md, without reading the rest of the file. */
export function readSkillMetadataText(path: string): { fields: Record<string, string> } | null {
  let fd: number | undefined;
  try {
    fd = openSync(path, "r");
    const buffer = Buffer.alloc(FRONTMATTER_READ_BYTES);
    const read = readSync(fd, buffer, 0, FRONTMATTER_READ_BYTES, 0);
    const head = buffer.subarray(0, read).toString("utf8");
    const parsed = readSkillFrontmatter(head);
    return parsed ? { fields: parsed.fields } : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

interface ManifestFacts {
  version: string;
  defaultEnabled: boolean;
  triggerTerms: string[];
  requiredCapabilities: string[];
}

function manifestFacts(directory: string): ManifestFacts {
  const fallback: ManifestFacts = { version: "0.0.0", defaultEnabled: true, triggerTerms: [], requiredCapabilities: [] };
  try {
    const raw: unknown = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"));
    if (!raw || typeof raw !== "object") return fallback;
    const record = raw as Record<string, unknown>;
    const strings = (value: unknown): string[] =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
    return {
      version: typeof record.version === "string" ? record.version : fallback.version,
      defaultEnabled: typeof record.defaultEnabled === "boolean" ? record.defaultEnabled : true,
      triggerTerms: strings(record.triggerTerms),
      requiredCapabilities: strings(record.requiredCapabilities),
    };
  } catch {
    return fallback;
  }
}

function discoverOne(directory: string, source: "bundled" | "user"): SkillMetadata | { error: string } {
  const skillPath = join(directory, "SKILL.md");
  if (!existsSync(skillPath)) return { error: "no SKILL.md" };
  const frontmatter = readSkillMetadataText(skillPath);
  if (!frontmatter) return { error: "SKILL.md has no YAML frontmatter at the top" };
  const { name = "", description = "" } = frontmatter.fields;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) {
    return { error: `frontmatter name ${JSON.stringify(name)} is not a valid skill name` };
  }
  if (!description || description.length > 1024) {
    return { error: "frontmatter description is required and must be at most 1024 characters" };
  }
  const manifest = manifestFacts(directory);
  const tools = frontmatter.fields.tools
    ?.split(",").map((tool) => tool.trim().toLowerCase()).filter(Boolean);
  return {
    id: name,
    name,
    description,
    version: manifest.version,
    directory,
    source,
    defaultEnabled: manifest.defaultEnabled,
    triggerTerms: manifest.triggerTerms,
    requiredCapabilities: manifest.requiredCapabilities,
    ...(tools?.length ? { tools } : {}),
    ...(parseCostTier(frontmatter.fields["cost-tier"]) ? { costTier: parseCostTier(frontmatter.fields["cost-tier"]) } : {}),
    metadataTokens: metadataTokens(name, description),
  };
}

/** Level 1 — metadata only. A folder whose frontmatter cannot be read is
 * skipped, not fatal: one bad skill must not hide the rest. */
export function discoverSkills(root: string, source: "bundled" | "user"): SkillDiscovery {
  const skills: SkillMetadata[] = [];
  const skipped: SkillDiscovery["skipped"] = [];
  if (!existsSync(root)) return { skills, skipped };
  for (const name of readdirSync(root).sort()) {
    const directory = join(root, name);
    let isDirectory = false;
    try {
      isDirectory = statSync(directory).isDirectory();
    } catch {
      continue;
    }
    if (!isDirectory) continue;
    const found = discoverOne(directory, source);
    if ("error" in found) skipped.push({ id: name, reason: found.error });
    else skills.push(found);
  }
  return { skills, skipped };
}

/** Level 1 over both roots. The bundled skill wins on a name clash. */
export function discoverSkillRoots(bundledRoot: string, userRoot: string): SkillDiscovery {
  const bundled = discoverSkills(bundledRoot, "bundled");
  const user = discoverSkills(userRoot, "user");
  const seen = new Set(bundled.skills.map((skill) => skill.id));
  return {
    skills: [...bundled.skills, ...user.skills.filter((skill) => !seen.has(skill.id))],
    skipped: [...bundled.skipped, ...user.skipped],
  };
}

/** Level 1 rendering: the `<available_skills>` index the model sees at
 * startup, one `name: description` line per skill. */
export function renderAvailableSkillsIndex(skills: readonly SkillMetadata[]): string {
  if (!skills.length) return "";
  const lines = skills.map((skill) => `- ${skill.id}: ${skill.description}`).join("\n");
  return `\n\n<available_skills>\n${lines}\n</available_skills>`;
}

/** The same index for skills already loaded as BundledSkill, minus the
 * ones whose full body is already in context. Bodies stay trigger-gated;
 * the index only teaches the model what exists so it can call a skill
 * by /name mid-turn. */
export function renderSkillIndex(
  all: readonly BundledSkill[],
  selected: readonly BundledSkill[],
): string {
  const selectedIds = new Set(selected.map((skill) => skill.manifest.id));
  const rest = all.filter((skill) => !selectedIds.has(skill.manifest.id));
  if (!rest.length) return "";
  const lines = rest.map((skill) => `- ${skill.manifest.id}: ${skill.manifest.description}`).join("\n");
  return `\n\n<sanremes-skill-index>\n${lines}\n</sanremes-skill-index>`;
}

export interface AllowListCheck {
  allowed: string[];
  denied: string[];
}

/** The host's allow-list decides: a skill proposes tools, the host
 * disposes. A skill that declares no tools is unrestricted by this check. */
export function enforceSkillToolAllowList(
  declared: readonly string[] | undefined,
  hostTools: Iterable<string>,
): AllowListCheck {
  const host = new Set([...hostTools].map((tool) => tool.toLowerCase()));
  const allowed: string[] = [];
  const denied: string[] = [];
  for (const tool of declared ?? []) {
    (host.has(tool.toLowerCase()) ? allowed : denied).push(tool);
  }
  return { allowed, denied };
}

/** Activation over already-loaded BundledSkill objects — the turn path's
 * seam. Same routing as selectBundledSkills (enabled, capabilities,
 * trigger-term substring) plus explicit /name invocation and the token
 * budget; skills past the budget stay visible in the index, unloaded.
 * The tool allow-list applies only when the caller supplies hostTools:
 * without a host tool inventory there is nothing to check against, and
 * the frontmatter is not parsed at all on that path. */
export function selectActivatedSkills(
  text: string,
  capabilities: Iterable<string>,
  skills: readonly BundledSkill[],
  options: Omit<ActivationOptions, "capabilities"> = {},
): BundledSkill[] {
  const metadata: SkillMetadata[] = skills.map((skill) => {
    const tools = options.hostTools === undefined
      ? undefined
      : parseSkillMdTools(skill.instructions);
    return {
      id: skill.manifest.id,
      name: skill.manifest.name,
      description: skill.manifest.description,
      version: skill.manifest.version,
      directory: skill.directory,
      source: "bundled",
      defaultEnabled: skill.manifest.defaultEnabled,
      triggerTerms: skill.manifest.triggerTerms,
      requiredCapabilities: skill.manifest.requiredCapabilities,
      ...(tools?.length ? { tools } : {}),
      metadataTokens: metadataTokens(skill.manifest.id, skill.manifest.description),
      bodyBytes: Buffer.byteLength(skill.instructions, "utf8"),
    };
  });
  const { selected } = activateSkills(text, metadata, { ...options, capabilities });
  const byId = new Map(skills.map((skill) => [skill.manifest.id, skill]));
  return selected.flatMap((entry) => {
    const skill = byId.get(entry.id);
    return skill ? [skill] : [];
  });
}

function parseSkillMdTools(instructions: string): string[] | undefined {
  const frontmatter = readSkillFrontmatter(instructions);
  const tools = frontmatter?.fields.tools
    ?.split(",").map((tool) => tool.trim().toLowerCase()).filter(Boolean);
  return tools?.length ? tools : undefined;
}

export interface ActivationOptions {
  capabilities?: Iterable<string>;
  /** Tools the host offers. When given, a skill declaring a tool outside
   * it is blocked instead of failing mid-turn. */
  hostTools?: Iterable<string>;
  budgetTokens?: number;
  /** When true, a skill whose body trips the static scan stays blocked
   * unless its id is in `approvedIds` — the approval card's decision. */
  requireApprovalForFlagged?: boolean;
  approvedIds?: ReadonlySet<string>;
}

export interface Activation {
  selected: SkillMetadata[];
  blocked: Array<{ skill: SkillMetadata; reason: string }>;
  /** Matched, but the budget ran out before this skill. */
  deferred: SkillMetadata[];
  tokens: number;
}

function explicitInvocation(text: string, id: string): boolean {
  return new RegExp(`(?:^|\\s)/${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$|[.,!?])`).test(text);
}

/** Level 2 — activation. Same routing as selectBundledSkills (enabled,
 * capabilities, trigger-term substring) plus explicit /name invocation,
 * the tool allow-list, the scan gate, and the token budget. The budget is
 * accounted from file size (bytes/4) so activation never reads a body it
 * cannot afford; loadSkillBody enforces the exact cap on read. */
export function activateSkills(
  text: string,
  skills: readonly SkillMetadata[],
  options: ActivationOptions = {},
): Activation {
  const haystack = text.toLowerCase();
  const available = new Set(options.capabilities ?? []);
  const budget = options.budgetTokens ?? DEFAULT_ACTIVATION_TOKEN_BUDGET;
  const selected: SkillMetadata[] = [];
  const blocked: Activation["blocked"] = [];
  const deferred: SkillMetadata[] = [];
  let tokens = 0;
  for (const skill of skills) {
    if (!skill.defaultEnabled) continue;
    if (!skill.requiredCapabilities.every((capability) => available.has(capability))) continue;
    const triggered = skill.triggerTerms.some((term) => haystack.includes(term.toLowerCase())) ||
      explicitInvocation(text, skill.id);
    if (!triggered) continue;
    if (options.hostTools !== undefined) {
      const { denied } = enforceSkillToolAllowList(skill.tools, options.hostTools);
      if (denied.length) {
        blocked.push({ skill, reason: `declares tools the host does not offer: ${denied.join(", ")}` });
        continue;
      }
    }
    let size = skill.bodyBytes;
    if (size === undefined) {
      try {
        size = statSync(join(skill.directory, "SKILL.md")).size;
      } catch {
        blocked.push({ skill, reason: "SKILL.md could not be read" });
        continue;
      }
    }
    const estimate = Math.ceil(size / 4);
    if (options.requireApprovalForFlagged === true && !(options.approvedIds?.has(skill.id) ?? false)) {
      let body = "";
      try {
        body = readFileSync(join(skill.directory, "SKILL.md"), "utf8");
      } catch {
        blocked.push({ skill, reason: "SKILL.md could not be read" });
        continue;
      }
      const findings = scanSkillText(body);
      if (findings.length) {
        blocked.push({ skill, reason: `needs human approval before it can run: ${findings.join("; ")}` });
        continue;
      }
    }
    if (tokens + estimate > budget) {
      deferred.push(skill);
      continue;
    }
    tokens += estimate;
    selected.push(skill);
  }
  return { selected, blocked, deferred, tokens };
}

/** Level 2 — the body. Read only when the skill is activated, and refused
 * when it breaks the budgets, so an oversized skill cannot eat the turn. */
export function loadSkillBody(entry: SkillMetadata): { body: string } | { error: string } {
  let raw: string;
  try {
    raw = readFileSync(join(entry.directory, "SKILL.md"), "utf8");
  } catch {
    return { error: `SKILL.md for ${entry.id} could not be read` };
  }
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  if (lines.length > SKILL_MD_MAX_LINES) {
    return { error: `SKILL.md for ${entry.id} is ${lines.length} lines; keep it under ${SKILL_MD_MAX_LINES}` };
  }
  if (estimateTokens(raw) > SKILL_BODY_MAX_TOKENS) {
    return { error: `SKILL.md for ${entry.id} is over the ${SKILL_BODY_MAX_TOKENS}-token body budget` };
  }
  return { body: raw };
}

/** Level 3 — one resource file, one level deep. Anything else (a deeper
 * path, `..`, an absolute path, a hidden file) is refused, and nothing
 * here is ever executed: scripts load as text for the model to read. */
export function loadSkillResource(
  entry: SkillMetadata,
  relativePath: string,
): { path: string; content: string } | { error: string } {
  if (!RESOURCE_PATH.test(relativePath)) {
    return { error: `${JSON.stringify(relativePath)} is not a one-level scripts/, references/ or assets/ file` };
  }
  const full = join(entry.directory, relativePath);
  let size = 0;
  try {
    size = statSync(full).size;
  } catch {
    return { error: `${relativePath} does not exist in ${entry.id}` };
  }
  if (size > SKILL_FILE_MAX_BYTES) {
    return { error: `${relativePath} is larger than ${SKILL_FILE_MAX_BYTES / 1024}KB` };
  }
  try {
    return { path: relativePath, content: readFileSync(full, "utf8") };
  } catch {
    return { error: `${relativePath} could not be read` };
  }
}
