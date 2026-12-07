// Per-topic access: a thread's file + shell work stays inside its project
// folder ("restricted") or runs with the bot's normal scope ("full").
// The folder half is the thread's own: task.cwd, else the bot's cwd, else
// its own folder under task-workspaces. The mode is stored on the task
// record (WireTask.accessMode) and reaches a turn through the turn env
// (SANREMES_TOPIC_ACCESS / SANREMES_TOPIC_FOLDER), so the check runs where
// the session-mode guard runs, in agents-call, with no store import here.
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";

import { DATA_DIR } from "./config.ts";
import { classifyTool } from "./governance/classify.ts";
import { bareToolName } from "./readonly-guard.ts";
import { skillsLibraryRoot } from "./skill-library.ts";
import { workspaceDirFor } from "./workspace.ts";

export type TopicAccessMode = "restricted" | "full";

export function parseTopicAccessMode(value: unknown): TopicAccessMode | null {
  return value === "restricted" || value === "full" ? value : null;
}

export interface TopicAccessScope {
  mode: TopicAccessMode;
  /** The folder this thread's file + shell work is confined to. */
  folder: string;
  /** Read-only carve-out outside the folder: the skills library and the
   * bot's own workspace (nanobot's "skills and agent memory wiki"). */
  readOutside: string[];
}

/** A thread's own folder, where it runs without a working folder of its own. */
export function ownTopicFolder(botId: string, threadId: string, dataDir: string = DATA_DIR): string {
  return join(dataDir, "task-workspaces", botId, threadId);
}

export function resolveTopicFolder(
  task: { cwd?: string | null } | null | undefined,
  bot: { cwd?: string | null } | null | undefined,
  botId: string,
  threadId: string,
  dataDir: string = DATA_DIR,
): string {
  if (typeof task?.cwd === "string" && task.cwd) return resolve(task.cwd);
  if (task?.cwd === null) return ownTopicFolder(botId, threadId, dataDir);
  if (typeof bot?.cwd === "string" && bot.cwd) return resolve(bot.cwd);
  return ownTopicFolder(botId, threadId, dataDir);
}

/** Read-only carve-out outside a Restricted thread's folder: the skills
 * library and the bot's own workspace. */
export function topicAccessReadOutside(botId: string, dataDir: string = DATA_DIR): string[] {
  return [skillsLibraryRoot(dataDir), workspaceDirFor(botId, dataDir)];
}

export function topicAccessScopeFor(
  task: { accessMode?: TopicAccessMode | string; cwd?: string | null } | null | undefined,
  bot: { cwd?: string | null } | null | undefined,
  botId: string,
  threadId: string,
  dataDir: string = DATA_DIR,
): TopicAccessScope {
  return {
    mode: parseTopicAccessMode(task?.accessMode) ?? "full",
    folder: resolveTopicFolder(task, bot, botId, threadId, dataDir),
    readOutside: topicAccessReadOutside(botId, dataDir),
  };
}

/** True when candidate resolves inside folder (relative paths resolve
 * against the folder, so `..` escapes are caught). Symlinks are not
 * followed: a link inside the folder pointing out is not caught here. */
export function isPathInside(folder: string, candidate: string): boolean {
  const resolved = resolve(folder, candidate);
  const rel = relative(resolve(folder), resolved);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

const PATH_ARG_KEYS = new Set(["path", "file_path", "filepath", "file", "filename", "directory", "dir"]);

function pathArgs(args: unknown): string[] {
  if (!args || typeof args !== "object" || Array.isArray(args)) return [];
  const found: string[] = [];
  for (const [key, value] of Object.entries(args as Record<string, unknown>)) {
    if (PATH_ARG_KEYS.has(key) && typeof value === "string" && value) found.push(value);
  }
  return found;
}

function commandArg(args: unknown): string | undefined {
  if (!args || typeof args !== "object" || Array.isArray(args)) return undefined;
  const command = (args as Record<string, unknown>).command;
  return typeof command === "string" ? command : undefined;
}

/** Absolute-path tokens in a shell command: POSIX, Windows drive, UNC, and
 * `~` (expanded). Relative tokens resolve inside the folder by
 * construction, so only absolute ones can escape. Quoting and escapes can
 * smuggle a path past this scan, so it is a backstop, not a sandbox. */
const ABSOLUTE_PATH_TOKEN = /(?:^|[\s"'=:(])(~(?:\/[^\s"'\\]*)?|[A-Za-z]:[\\/][^\s"'\\]*|\\\\[^\s"'\\]+\\[^\s"'\\]+|\/[^\s"'\\]+)/g;

function absolutePathsOutside(command: string, folder: string): string[] {
  const outside: string[] = [];
  for (const match of command.matchAll(ABSOLUTE_PATH_TOKEN)) {
    const token = match[1]!;
    if (token.startsWith("//")) continue;
    const candidate = token === "~" || token.startsWith("~/") ? join(homedir(), token.slice(1)) : token;
    if (!isPathInside(folder, candidate)) outside.push(token);
  }
  return outside;
}

const SHARED_COMPUTER_WRITE_ACTIONS = new Set(["write_file", "edit_file", "append_file", "delete_file", "run_command", "computer_call"]);

export interface TopicAccessRefusal {
  allowed: false;
  reason: string;
}

/**
 * The access answer for one tool call in this thread: null when the mode
 * has no opinion (full, or a call with nothing to confine), otherwise
 * whether it may run and why. Runs beside the session-mode guard, before
 * Layer C.
 */
export function topicAccessAllows(
  scope: TopicAccessScope | undefined,
  tool: string,
  args: unknown,
): TopicAccessRefusal | null {
  if (!scope || scope.mode !== "restricted" || !tool) return null;
  const bare = bareToolName(tool);
  const toolClass = classifyTool(tool);
  const folder = scope.folder;
  const outside = (where: string) => `Topic access is Restricted: ${where} stays inside ${folder}. Switch this topic back to Full access to run it.`;

  if (bare === "shared_computer") {
    const action = (args && typeof args === "object" && !Array.isArray(args) && typeof (args as Record<string, unknown>).action === "string")
      ? (args as Record<string, unknown>).action as string : "";
    if (SHARED_COMPUTER_WRITE_ACTIONS.has(action)) {
      return { allowed: false, reason: outside(`"${action}" on a shared computer acts outside the project folder`) };
    }
    return null;
  }
  // Remote shells run on another machine, outside the local project folder,
  // whatever their command says; the Python sandbox is already confined to
  // its own empty folder, so it needs no refusal here.
  if (bare === "vm_exec") {
    return { allowed: false, reason: outside(`"vm_exec" runs on a VM, outside the project folder`) };
  }
  if (toolClass === "computer-use" && (bare === "run_command" || bare === "computer_call")) {
    return { allowed: false, reason: outside(`"${bare}" runs outside the project folder`) };
  }
  if (toolClass === "file-write" || toolClass === "file-delete") {
    const escaping = pathArgs(args).filter((path) => !isPathInside(folder, path));
    if (escaping.length > 0) {
      return { allowed: false, reason: outside(`"${tool}" on ${escaping[0]} is outside the project folder`) };
    }
    return null;
  }
  if (toolClass === "shell") {
    const command = commandArg(args);
    if (command === undefined) return null;
    const escaping = absolutePathsOutside(command, folder);
    if (escaping.length > 0) {
      return { allowed: false, reason: outside(`a shell command touching ${escaping[0]} is outside the project folder`) };
    }
    return null;
  }
  if (toolClass === "read" || bare === "attach_file") {
    const escaping = pathArgs(args).filter((path) => !isPathInside(folder, path) && !scope.readOutside.some((root) => isPathInside(root, path)));
    if (escaping.length > 0) {
      return { allowed: false, reason: outside(`reading ${escaping[0]} is outside the project folder`) };
    }
    return null;
  }
  return null;
}

/** What the model is told about this thread's access, beside the turn mode. */
export function topicAccessPrompt(scope: TopicAccessScope | undefined): string {
  if (!scope || scope.mode !== "restricted") return "";
  return ` Topic access is Restricted: only read or change files inside ${scope.folder}. Do not read, write, run, or list anything outside it — the skills library and this bot's own workspace are the only places outside it you may read. If the work needs a file elsewhere, say which file and let the person switch this topic to Full access.`;
}
