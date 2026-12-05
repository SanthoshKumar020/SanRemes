// Readonly guard: a per-session tool guard in three modes, plus a fourth that only
// changes what the model is told. Read-only runs inspection tools and allowlisted
// read-only shell commands, and blocks everything that writes, sends or drives a
// computer. Plan adds planning tools to that. Debug keeps every tool (kilocode's
// Debug traces issues with full tools) and only changes the turn's instructions.
// Normal has no opinion. A session mode, not a governance rewrite: Layer C still
// denies what it denies, and this guard runs before it. Modes live in memory per
// thread, like the session scope.
import { classifyTool } from "./governance/classify.ts";

export type SessionMode = "read-only" | "plan" | "debug" | "normal";

export interface GuardResult {
  allowed: boolean;
  reason: string;
}

const modes = new Map<string, SessionMode>();

/** Planning tools a plan session may use on top of the read-only set. */
const PLAN_TOOLS = new Set(["todowrite", "task", "askuserquestion"]);

/** Inspection tools outside the read class: a screenshot changes nothing. */
const READONLY_EXTRA_TOOLS = new Set(["screenshot"]);

/** Shell commands that only read: the first word of each piped segment must be one of these. */
const READONLY_COMMANDS = new Set([
  "ls", "cat", "head", "tail", "grep", "rg", "find", "pwd", "wc", "diff", "echo",
  "sort", "uniq", "which", "file", "stat", "du", "df", "tree", "less", "more",
]);

/** git subcommands that only read. */
const READONLY_GIT_SUBCOMMANDS = new Set([
  "status", "diff", "log", "show", "branch", "blame", "rev-parse", "ls-files",
]);

/** Shell metacharacters that let one command smuggle in another, or write somewhere. */
const COMMAND_METACHARACTERS = /[;&<>`$()\\\n]/u;

export function bareToolName(tool: string): string {
  return tool.replace(/^(?:mcp__[^_]+__|agents__?)/, "").toLowerCase();
}

/** Whether a shell command only reads: every piped segment starts with an allowlisted command. */
export function isReadOnlyCommand(command: unknown): boolean {
  if (typeof command !== "string" || !command.trim()) return false;
  if (COMMAND_METACHARACTERS.test(command)) return false;
  if (/^\s*(sudo|doas|su)\b/u.test(command)) return false;
  for (const segment of command.split("|")) {
    const words = segment.trim().split(/\s+/u).filter(Boolean);
    if (words.length === 0) return false;
    const first = words[0]!.toLowerCase();
    if (first === "git") {
      const sub = words[1]?.toLowerCase();
      if (!sub || !READONLY_GIT_SUBCOMMANDS.has(sub)) return false;
      continue;
    }
    if (!READONLY_COMMANDS.has(first)) return false;
  }
  return true;
}

/** This thread's mode; "normal" when nobody set one. */
export function sessionMode(threadId: string | undefined): SessionMode {
  if (!threadId) return "normal";
  return modes.get(threadId) ?? "normal";
}

/** Sets a thread's mode; false when the thread id or mode is not usable. */
export function setSessionMode(threadId: string, mode: SessionMode): boolean {
  if (!threadId || (mode !== "read-only" && mode !== "plan" && mode !== "debug" && mode !== "normal")) return false;
  if (mode === "normal") modes.delete(threadId);
  else modes.set(threadId, mode);
  return true;
}

export function clearSessionMode(threadId: string): void {
  modes.delete(threadId);
}

function commandArg(args: unknown): unknown {
  if (!args || typeof args !== "object" || Array.isArray(args)) return undefined;
  return (args as Record<string, unknown>).command;
}

/**
 * The guard's answer for one tool call in this thread: null when the mode has no
 * opinion (normal, or a call the mode allows), otherwise whether it may run and why.
 */
export function guardAllows(threadId: string | undefined, tool: string, args: unknown): GuardResult | null {
  const mode = sessionMode(threadId);
  if (mode === "normal" || mode === "debug" || !tool) return null;
  const bare = bareToolName(tool);
  const toolClass = classifyTool(tool);
  if (toolClass === "read" || READONLY_EXTRA_TOOLS.has(bare)) return null;
  if (mode === "plan" && PLAN_TOOLS.has(bare)) return null;
  if (toolClass === "shell") {
    if (bare === "exec_status") return null;
    if (isReadOnlyCommand(commandArg(args))) return null;
  }
  return {
    allowed: false,
    reason: `Session mode is "${mode}": "${tool}" can change state, so it was not run. Switch the session back to normal to run it.`,
  };
}
