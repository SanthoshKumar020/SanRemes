// Agent Mixer: four enforced dials on how much a coding agent may change. Edits
// allowed, write-scope globs, a per-turn line budget, and a new-dependency policy.
// Enforced in the agents tool path where code changes are applied — direct file-write
// tools, shared-computer file actions, and shell installs — after Layer C, so Layer C
// still denies what it denies. A denial names the dial that stopped it. Dials are
// per bot and permissive until the person sets them; the line budget resets when a
// new turn starts (recordSessionIntent calls resetMixerTurn).
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";
import { classifyTool } from "./governance/classify.ts";

export const AGENT_MIXER_FILE = "agent-mixer.json";

export type NewDependencyPolicy = "deny" | "ask" | "allow";
export type MixerDial = "edits" | "write-scope" | "line-budget" | "new-dependencies";

export interface MixerDials {
  editsAllowed: boolean;
  writeScope: string[];
  lineBudgetPerTurn: number | null;
  newDependencies: NewDependencyPolicy;
}

export const DEFAULT_MIXER_DIALS: MixerDials = {
  editsAllowed: true,
  writeScope: ["**"],
  lineBudgetPerTurn: null,
  newDependencies: "allow",
};

export interface MixerCheckResult {
  dial: MixerDial;
  verdict: "deny" | "ask";
  reason: string;
}

export interface MixerCheckInput {
  botId: string;
  threadId: string;
  tool: string;
  args: unknown;
  /** The file's current contents, when the caller has them: without it a package.json edit cannot prove a dependency is new. */
  previousContent?: string;
}

const WRITE_ACTIONS = new Set(["write_file", "edit_file", "append_file"]);
const MAX_BOTS = 500;
const MAX_SCOPE_GLOBS = 100;

/** Lines already changed in this turn, per thread; reset when a new turn starts. */
const turnLines = new Map<string, number>();

export function mixerTurnLines(threadId: string): number {
  return turnLines.get(threadId) ?? 0;
}

export function resetMixerTurn(threadId: string): void {
  turnLines.delete(threadId);
}

function globToRegExp(glob: string): RegExp | null {
  let out = "^";
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i]!;
    if (char === "*") {
      if (glob[i + 1] === "*") {
        if (glob[i + 2] === "/") { out += "(?:.*/)?"; i += 2; }
        else { out += ".*"; i += 1; }
      } else {
        out += "[^/]*";
      }
    } else if (char === "?") {
      out += "[^/]";
    } else if ("+|()^${}.[]\\".includes(char)) {
      out += `\\${char}`;
    } else {
      out += char;
    }
  }
  out += "$";
  try {
    return new RegExp(out, "u");
  } catch {
    return null;
  }
}

/** Whether a path is inside any of the scope globs. */
export function inWriteScope(path: string, globs: string[]): boolean {
  const cleaned = path.replace(/^\.\//u, "").replace(/^\//u, "");
  return globs.some((glob) => globToRegExp(glob)?.test(cleaned) ?? false);
}

/** Lines in a change: a trailing newline ends the last line, it does not add one. */
export function countLines(text: string | undefined): number {
  if (!text) return 0;
  const parts = text.split("\n");
  return parts.length - (text.endsWith("\n") ? 1 : 0);
}

function mixerPath(dataDir: string): string {
  return join(dataDir, AGENT_MIXER_FILE);
}

function cleanDials(value: unknown): MixerDials | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  const writeScope = Array.isArray(entry.writeScope)
    ? entry.writeScope.filter((glob): glob is string => typeof glob === "string" && glob.length > 0 && glob.length <= 256).slice(0, MAX_SCOPE_GLOBS)
    : null;
  const lineBudget = entry.lineBudgetPerTurn === null || entry.lineBudgetPerTurn === undefined
    ? null
    : typeof entry.lineBudgetPerTurn === "number" && Number.isInteger(entry.lineBudgetPerTurn) && entry.lineBudgetPerTurn >= 1 && entry.lineBudgetPerTurn <= 100_000
      ? entry.lineBudgetPerTurn
      : undefined;
  if (lineBudget === undefined) return null;
  return {
    editsAllowed: entry.editsAllowed === undefined ? true : entry.editsAllowed === true,
    writeScope: writeScope !== null && writeScope.length > 0 ? writeScope : ["**"],
    lineBudgetPerTurn: lineBudget,
    newDependencies: entry.newDependencies === "deny" || entry.newDependencies === "ask" || entry.newDependencies === "allow"
      ? entry.newDependencies
      : "allow",
  };
}

function readDials(dataDir: string): Map<string, MixerDials> {
  const path = mixerPath(dataDir);
  const dials = new Map<string, MixerDials>();
  if (!existsSync(path)) return dials;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return dials;
    const bots = (parsed as { bots?: unknown }).bots;
    if (!bots || typeof bots !== "object" || Array.isArray(bots)) return dials;
    for (const [botId, value] of Object.entries(bots as Record<string, unknown>)) {
      const cleaned = cleanDials(value);
      if (cleaned) dials.set(botId, cleaned);
      if (dials.size >= MAX_BOTS) break;
    }
  } catch {
    return dials;
  }
  return dials;
}

/** This bot's dials: stored dials over the permissive defaults. */
export function mixerFor(botId: string, dataDir: string = DATA_DIR): MixerDials {
  if (!botId || botId.length > 128) return { ...DEFAULT_MIXER_DIALS };
  return readDials(dataDir).get(botId) ?? { ...DEFAULT_MIXER_DIALS };
}

/** Sets one bot's dials; false when the bot id or the dials are not usable. */
export function setMixer(botId: string, dials: Partial<MixerDials>, dataDir: string = DATA_DIR): boolean {
  if (!botId || botId.length > 128) return false;
  const cleaned = cleanDials({ ...mixerFor(botId, dataDir), ...dials });
  if (!cleaned) return false;
  const all = readDials(dataDir);
  all.set(botId, cleaned);
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const bots: Record<string, MixerDials> = {};
  for (const [id, entry] of [...all.entries()].sort((a, b) => a[0].localeCompare(b[0]))) bots[id] = entry;
  writeFileAtomic(mixerPath(dataDir), `${JSON.stringify({ version: 1, bots }, null, 2)}\n`, { mode: 0o600 });
  return true;
}

function argsRecord(args: unknown): Record<string, unknown> | null {
  return args && typeof args === "object" && !Array.isArray(args) ? args as Record<string, unknown> : null;
}

function argString(record: Record<string, unknown> | null, ...keys: string[]): string | undefined {
  if (!record) return undefined;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string") return value;
  }
  return undefined;
}

const INSTALL_MANAGERS: Record<string, string[]> = {
  npm: ["install", "i", "add"],
  pnpm: ["add", "install", "i"],
  yarn: ["add", "install"],
  bun: ["add", "install"],
  pip: ["install"],
  pip3: ["install"],
};

/** Package names a shell segment installs, or null when it installs nothing new. */
export function installedPackages(command: string): string[] | null {
  const found: string[] = [];
  for (const segment of command.split(/[;&|\n]/u)) {
    const words = segment.trim().split(/\s+/u).filter(Boolean);
    if (words.length < 2) continue;
    const manager = words[0]!.toLowerCase();
    const verbs = INSTALL_MANAGERS[manager];
    if (!verbs || !verbs.includes(words[1]!.toLowerCase())) continue;
    for (const word of words.slice(2)) {
      if (word.startsWith("-")) continue;
      const name = word.split("@")[0]!.split("==")[0]!.split(">=")[0]!.split("[")[0]!;
      if (name) found.push(name);
    }
  }
  return found.length ? [...new Set(found)] : null;
}

function dependencyNames(text: string | undefined): string[] {
  if (!text) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
    const entry = parsed as Record<string, unknown>;
    const names: string[] = [];
    for (const key of ["dependencies", "devDependencies"]) {
      const group = entry[key];
      if (group && typeof group === "object" && !Array.isArray(group)) names.push(...Object.keys(group as Record<string, unknown>));
    }
    return names;
  } catch {
    return [];
  }
}

/** Dependency names the new content adds over the previous content, if that can be told. */
export function newDependencyNames(newContent: string | undefined, previousContent: string | undefined, oldText: string | undefined): string[] {
  const next = dependencyNames(newContent);
  if (next.length === 0) return [];
  const previous = new Set(dependencyNames(previousContent));
  if (previousContent !== undefined) return next.filter((name) => !previous.has(name));
  if (oldText !== undefined) {
    const before = new Set(dependencyNames(oldText));
    return next.filter((name) => !before.has(name));
  }
  return [];
}

function isPackageJson(path: string | undefined): boolean {
  return typeof path === "string" && /(?:^|\/)package\.json$/u.test(path);
}

/**
 * The mixer's answer for one tool call: null when every dial passes — and the change's
 * lines are then counted against the turn's budget — or the dial that stopped it.
 */
export function mixerCheck(input: MixerCheckInput, dataDir: string = DATA_DIR): MixerCheckResult | null {
  const record = argsRecord(input.args);
  const toolClass = classifyTool(input.tool);
  const isSharedWrite = input.tool === "shared_computer" && typeof record?.action === "string" && WRITE_ACTIONS.has(record.action);
  const isDirectWrite = toolClass === "file-write";
  const isShell = toolClass === "shell";
  if (!isSharedWrite && !isDirectWrite && !isShell) return null;
  const dials = mixerFor(input.botId, dataDir);
  if (isShell) {
    const command = argString(record, "command");
    const packages = command ? installedPackages(command) : null;
    if (!packages) return null;
    return dependencyVerdict(dials, packages);
  }
  if (!dials.editsAllowed) {
    return { dial: "edits", verdict: "deny", reason: "The agent mixer has edits turned off for this bot, so no file change runs." };
  }
  const path = argString(record, "path");
  if (path !== undefined && !inWriteScope(path, dials.writeScope)) {
    return { dial: "write-scope", verdict: "deny", reason: `The agent mixer only allows writes inside ${dials.writeScope.join(", ")}; "${path}" is outside that scope.` };
  }
  const content = argString(record, "content", "new_text", "text");
  const lines = countLines(content);
  if (dials.lineBudgetPerTurn !== null) {
    const used = mixerTurnLines(input.threadId) + lines;
    if (used > dials.lineBudgetPerTurn) {
      return { dial: "line-budget", verdict: "deny", reason: `The agent mixer's per-turn line budget is ${dials.lineBudgetPerTurn} lines; this change would take the turn to ${used}.` };
    }
  }
  if (isPackageJson(path) && content !== undefined) {
    const added = newDependencyNames(content, input.previousContent, argString(record, "old_text"));
    if (added.length > 0) return dependencyVerdict(dials, added);
  }
  if (lines > 0) turnLines.set(input.threadId, mixerTurnLines(input.threadId) + lines);
  return null;
}

function dependencyVerdict(dials: MixerDials, packages: string[]): MixerCheckResult | null {
  if (dials.newDependencies === "allow") return null;
  const names = packages.join(", ");
  if (dials.newDependencies === "deny") {
    return { dial: "new-dependencies", verdict: "deny", reason: `The agent mixer forbids new dependencies for this bot; "${names}" would be added.` };
  }
  return { dial: "new-dependencies", verdict: "ask", reason: `The agent mixer asks a person about new dependencies for this bot; "${names}" would be added.` };
}
