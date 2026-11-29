/** The error feedback loop: after a turn that changed files, the Problems
 * panel diagnostics for those files and the tail of the last terminal
 * output go back to the bot as a follow-up message, so it can fix what it
 * left broken. Pure: the host supplies the diagnostics and the terminal
 * output, and the loop only decides what to feed back. At most two
 * automatic fix rounds per turn, and an error fed back in one round is
 * never fed back again in the next. */

import type { DiagnosticsEntry } from "./context";

/** Automatic fix rounds allowed per turn. The third round is the person's
 * call, not the loop's. */
export const MAX_FEEDBACK_ROUNDS = 2;
/** Diagnostics fed back in one round; the rest wait for the person. */
export const MAX_FEEDBACK_DIAGNOSTICS = 10;
/** Characters of terminal output fed back, taken from the end. */
export const MAX_FEEDBACK_TERMINAL_CHARS = 2000;
/** Cap on the whole follow-up message. */
export const MAX_FEEDBACK_MESSAGE_CHARS = 6000;

export interface FeedbackInput {
  /** Workspace-relative paths the turn changed. */
  changedFiles: string[];
  /** Problems entries for the changed files, as the host read them. */
  diagnostics: DiagnosticsEntry[];
  /** The last terminal output the host captured, if any. */
  terminalOutput: string;
}

/** Per-turn loop state. The host creates one at the start of a turn and
 * hands it back each round; it carries no file contents, only error keys. */
export interface FeedbackLoopState {
  round: number;
  /** Keys of the errors fed back in the previous round. */
  lastFedKeys: string[];
  /** Terminal tail fed back in the previous round. */
  lastTerminalTail: string;
}

export function createFeedbackState(): FeedbackLoopState {
  return { round: 0, lastFedKeys: [], lastTerminalTail: "" };
}

/** One error, identified by where it is and what it says. */
export function feedbackErrorKey(entry: DiagnosticsEntry): string {
  return `${entry.file}:${entry.line}:${entry.column}:${entry.message}`;
}

function diagnosticLine(entry: DiagnosticsEntry): string {
  return `- ${entry.file}:${entry.line}:${entry.column} ${entry.severity}: ${entry.message}`;
}

export type FeedbackStopReason = "no-errors" | "rounds-exhausted" | "unchanged";

export type FeedbackPlan =
  | { followUp: string; state: FeedbackLoopState }
  | { followUp: null; state: FeedbackLoopState; stopped: FeedbackStopReason };

/** Decides the next feedback round for a turn. Diagnostics for files the
 * turn did not change are ignored; the same error is never fed back twice
 * in a row; when nothing new remains the loop stops and says why. */
export function planFeedbackRound(state: FeedbackLoopState, input: FeedbackInput): FeedbackPlan {
  const changed = new Set(input.changedFiles);
  const seen = new Set<string>();
  const diagnostics: DiagnosticsEntry[] = [];
  for (const entry of input.diagnostics) {
    if (!changed.has(entry.file)) continue;
    const key = feedbackErrorKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    diagnostics.push(entry);
  }
  const capped = diagnostics.slice(0, MAX_FEEDBACK_DIAGNOSTICS);
  const terminalTail = input.terminalOutput.trim().slice(-MAX_FEEDBACK_TERMINAL_CHARS);
  const newKeys = capped.map(feedbackErrorKey).filter((key) => !state.lastFedKeys.includes(key));
  const terminalIsNew = terminalTail.length > 0 && terminalTail !== state.lastTerminalTail;

  if (capped.length === 0 && !terminalIsNew) {
    return { followUp: null, state, stopped: "no-errors" };
  }
  if (state.round >= MAX_FEEDBACK_ROUNDS) {
    return { followUp: null, state, stopped: "rounds-exhausted" };
  }
  if (newKeys.length === 0 && !terminalIsNew) {
    return { followUp: null, state, stopped: "unchanged" };
  }

  const lines: string[] = ["These errors remain after your last change — fix them."];
  const newDiagnostics = capped.filter((entry) => newKeys.includes(feedbackErrorKey(entry)));
  if (newDiagnostics.length > 0) {
    lines.push("", "Problems:");
    for (const entry of newDiagnostics) lines.push(diagnosticLine(entry));
  } else if (capped.length > 0) {
    lines.push("", "The same Problems entries remain — no new ones since the last round.");
  }
  if (terminalIsNew) {
    lines.push("", "Terminal (last output):", "```", terminalTail, "```");
  }
  lines.push("", "If you cannot fix them, say what is still failing instead of changing files again.");
  const followUp = lines.join("\n").slice(0, MAX_FEEDBACK_MESSAGE_CHARS);
  return {
    followUp,
    state: {
      round: state.round + 1,
      lastFedKeys: newDiagnostics.length > 0 ? newDiagnostics.map(feedbackErrorKey) : state.lastFedKeys,
      lastTerminalTail: terminalIsNew ? terminalTail : state.lastTerminalTail,
    },
  };
}

/** One line for the panel when the loop stops on its own. */
export function feedbackStopNote(reason: FeedbackStopReason): string {
  if (reason === "rounds-exhausted") {
    return `Tried ${MAX_FEEDBACK_ROUNDS} automatic fix rounds — the remaining errors are yours to look at.`;
  }
  if (reason === "unchanged") {
    return "The same errors came back unchanged — the automatic fix loop stopped rather than repeat itself.";
  }
  return "No errors remain after this turn.";
}
