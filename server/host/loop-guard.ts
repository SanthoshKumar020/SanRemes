// The chip at 5, 10 and 20 repeats shows whatever the setting. Switched on, the guard acts only on one shell command
// failing the same way back to back: it steers one note at steerAt, and stops the turn at stopAt only when that is set,
// because a wait that fails until ready (`curl -f …/health`) is the same failure repeated. A turn waiting on a person
// or a computer is never acted on. A tool that runs no command gets a shorter leash of its own, always on: the same
// tool failing the same way twice earns a note, and a third identical failure stops the turn, because a search, a
// read or a fetch that fails the same way will not succeed on the next try either. A lookup that succeeds with the
// same result twice earns the same note, and a third identical lookup never starts: a read or a scroll repeats for
// good reasons, a search returning the same answer does not. And a turn a person is watching may start at most
// maxToolsPerTurn calls that run no command — a search, a read, a fetch: it is steered to write what it verified so
// far at twenty below the limit, and stopped at the limit. Shell commands are not counted: their own guard steers and
// stops them, and a wait that fails until ready is never stopped by this one. A turn nobody is watching has no such
// budget; its own limits bind.
import { z } from "zod";

import { failedTurnTool } from "../../shared/failed-turn.ts";
import { nameIsCommand } from "../../shared/tool-name.ts";
import type { RuntimeEvent, SteerOutcome } from "../contracts.ts";
import { classifyTool } from "../governance/classify.ts";
import { quoteInNote } from "../peer-provenance.ts";
import { RepeatDetector, NAMELESS_TITLE, callKey, toolItemKey } from "../repeat-detector.ts";
import { RepeatStreak, failureDigest, successDigest } from "../repeat-streak.ts";
import { COMMAND_SUMMARY_MAX, previewIsPartial } from "../tool-summary.ts";

const COUNT_MIN = 2;
const COUNT_MAX = 1000;
const count = z.number().int().min(COUNT_MIN).max(COUNT_MAX);
const MAX_CORRECTIVE_ROUNDS = 5;

/** The `loopGuard` section of config.json. */
export const loopGuardConfigSchema = z.object({
  /** Off unless true; SANREMES_LOOP_GUARD=1 switches it on too. */
  enabled: z.boolean().optional(),
  /** Identical failures in a row before the note; 5 when unset. */
  steerAt: count.optional(),
  /** Identical failures in a row before the turn is stopped; unset never stops. SANREMES_LOOP_GUARD_STOP_AT wins; null clears. */
  stopAt: count.nullable().optional(),
  /** For a turn nobody is watching the guard is on whatever `enabled` says, unless this is false. */
  unattended: z.boolean().optional(),
  /** Identical failures in a row before such a turn is stopped; 20 when unset. SANREMES_LOOP_GUARD_UNATTENDED_STOP_AT wins. */
  unattendedStopAt: count.optional(),
  /** For bots on API models: times a turn that answers after a failed tool call is sent back to re-run it; 0 when unset. */
  correctiveRounds: z.number().int().min(0).max(MAX_CORRECTIVE_ROUNDS).optional(),
  /** Calls that run no command one attended turn may start before it is stopped; 100 when unset. SANREMES_TURN_MAX_TOOLS wins. */
  maxToolsPerTurn: count.optional(),
}).strict();
export type LoopGuardConfig = z.output<typeof loopGuardConfigSchema>;

export interface LoopGuardSettings {
  enabled: boolean;
  steerAt: number;
  /** At or below `steerAt`, the turn is stopped without a note first. */
  stopAt?: number;
  /** Calls that run no command one attended turn may start; an unattended turn has none, and its own limits bind. */
  maxToolsPerTurn?: number;
}

export const DEFAULT_STEER_AT = 5;

export const DEFAULT_UNATTENDED_STOP_AT = 20;

/** Calls that run no command one attended turn may start; twenty below it, the turn is steered to write what it verified so far. */
export const DEFAULT_MAX_TOOLS_PER_TURN = 100;
const BUDGET_STEER_BEFORE = 20;

const countFrom = (raw: string | undefined): number | undefined => {
  const parsed = raw?.trim() ? Number(raw.trim()) : NaN;
  return Number.isInteger(parsed) && parsed >= COUNT_MIN && parsed <= COUNT_MAX ? parsed : undefined;
};

/** For a turn a person is waiting on, off by default: it speaks into a running turn, and SANREMES_LOOP_GUARD_STOP_AT never
 * switches it on by itself. For a turn nobody is watching (`unattended`) it is on and stops the turn at
 * `unattendedStopAt`, or at `stopAt` when that is the lower; `off` in SANREMES_LOOP_GUARD_UNATTENDED_STOP_AT, or
 * `unattended: false` in config.json, leaves such a turn to the same settings as any other. */
export function loopGuardSettings(cfg: { loopGuard?: LoopGuardConfig }, env: NodeJS.ProcessEnv = process.env, unattended = false): LoopGuardSettings {
  const stopAt = countFrom(env.SANREMES_LOOP_GUARD_STOP_AT) ?? cfg.loopGuard?.stopAt ?? undefined;
  const envUnattended = env.SANREMES_LOOP_GUARD_UNATTENDED_STOP_AT?.trim().toLowerCase();
  const own = countFrom(envUnattended) ?? cfg.loopGuard?.unattendedStopAt ?? DEFAULT_UNATTENDED_STOP_AT;
  const maxToolsPerTurn = countFrom(env.SANREMES_TURN_MAX_TOOLS) ?? cfg.loopGuard?.maxToolsPerTurn ?? DEFAULT_MAX_TOOLS_PER_TURN;
  if (unattended && envUnattended !== "off" && cfg.loopGuard?.unattended !== false) {
    return { enabled: true, steerAt: cfg.loopGuard?.steerAt ?? DEFAULT_STEER_AT, stopAt: Math.min(own, stopAt ?? own) };
  }
  return {
    enabled: env.SANREMES_LOOP_GUARD === "1" || cfg.loopGuard?.enabled === true,
    steerAt: cfg.loopGuard?.steerAt ?? DEFAULT_STEER_AT,
    ...(stopAt === undefined ? {} : { stopAt }),
    maxToolsPerTurn,
  };
}

/** Only with the guard on, like the note and the stop. */
export function correctiveRounds(cfg: { loopGuard?: LoopGuardConfig }, env: NodeJS.ProcessEnv = process.env): number {
  return loopGuardSettings(cfg, env).enabled ? cfg.loopGuard?.correctiveRounds ?? 0 : 0;
}

type ActivityTool = { name: string; ok: false };

export interface LoopGuardDeps {
  /** Read on every tool start and completion, so a change reaches a running turn. */
  settings(threadId: string): LoopGuardSettings;
  append(threadId: string, tool: ActivityTool): void;
  /** Necessary for any action: the guard must never speak into or stop a conversation that is not working. */
  live(threadId: string): boolean;
  waiting(threadId: string): boolean;
  /** The decision a person's own message gets in the running turn. */
  canSteer(threadId: string): boolean;
  steer(threadId: string, note: string): Promise<SteerOutcome>;
  /** The person's Stop, for this cause; it writes its transcript rows before it returns. */
  interrupt(threadId: string, cause: string): Promise<unknown>;
  /** Never given the command: its text may hold a credential. */
  log?(line: string): void;
}

export interface LoopGuard {
  onEvent(event: RuntimeEvent): void;
  /** For a turn that ended without an event the guard sees (the stall watchdog), or a deleted thread. */
  settle(threadId: string): void;
}

const NOTICE_AT = [5, 10, 20] as const;
const MAX_CALLS_PER_TURN = 256;
const CALL_QUOTE_MAX = 160;
/** Identical failures of a tool that runs no command before the note, and before the turn is stopped. */
const FAILURE_STEER_AT = 2;
const FAILURE_STOP_AT = 3;
/** Identical successes of one lookup, with the same result, before the note, and before the third start is stopped. */
const SUCCESS_STEER_AT = 2;

interface CountedCall {
  key: string;
  tool: string;
  args: string;
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

function shown(key: string | null): CountedCall | null {
  if (!key) return null;
  const [tool, ...rest] = key.split(":");
  return { key, tool: tool!, args: rest.join(":") };
}

type ToolStart = Extract<RuntimeEvent, { type: "item.started" }>;

function countedCall(event: RuntimeEvent): CountedCall | null {
  // A bridged tool's ask names its governance class, not the call: the summary is only the tool's display name, so
  // twenty asks for different searches are twenty different calls, not one call twenty times.
  if (event.type === "request.opened" && event.requestType === "permission") {
    return event.tool === "other" ? null : shown(callKey(event.tool, event.summary));
  }
  if (event.type !== "item.started" || event.itemType !== "tool") return null;
  const key = toolItemKey(event.title, event.input);
  // The chip quotes the title only, never the input the key counts on.
  return key ? { key, tool: "tool", args: (event.title ?? "").trim() } : null;
}

/** The exact call, title and arguments together. The chip keys on the title alone, which names no call for a
 * single-token title, so a lookup's exact repeats are keyed here instead. */
function exactLookupCall(event: ToolStart): CountedCall | null {
  const title = (event.title ?? "").trim();
  if (!title || event.input === undefined) return null;
  return { key: `tool:${JSON.stringify([title, event.input])}`, tool: "tool", args: title };
}

/** Undefined for a start with no `summary` (it runs no shell command; ACP titles a read or a wait in words). Null when
 * the input or summary may be cut or masked: it still ran, so it ends the streak. Claude Code, pi and Muse title a
 * shell call "Bash", which the chip never counts; this key is what lets the guard act on them. */
function shellCall(event: ToolStart): CountedCall | null | undefined {
  const { summary, input } = event;
  const command = summary === undefined ? "" : oneLine(summary);
  if (summary === undefined || !command) return undefined;
  const cut = input !== undefined ? previewIsPartial(input) : summary.length >= COMMAND_SUMMARY_MAX || previewIsPartial(summary);
  if (cut) return null;
  const title = oneLine(event.title ?? "");
  const key = callKey("tool", [title, command, input ?? ""].filter(Boolean).join(" "));
  // Codex and ACP title a shell call with the command itself.
  return key ? { key, tool: !title || nameIsCommand(title) ? "tool" : title, args: command } : null;
}

/** Secrets masked before the cut, and no bracket or quote that could close the harness's note early. */
function quoted(call: CountedCall): string {
  return `“${quoteInNote(`${call.tool}: ${call.args}`, CALL_QUOTE_MAX).replace(/[“”]/g, '"')}”`;
}

/** Opened as `[SanRemes …]`, which model-written text cannot open, and never carrying what the command printed. */
function loopNote(call: string, streak: number): string {
  return `[SanRemes: this exact call has failed the same way ${streak} times in a row: ${call}. Change approach, or stop and report what is blocking.]`;
}

function loopCause(call: string, streak: number): string {
  return `the same call failed the same way ${streak} times in a row: ${call} — the turn was stopped`;
}

/** The tool a call is, from its title alone: the arguments differ between two runs of one stuck tool, so they are not
 * part of it. Null when the title names no tool: a bare "MCP: tool" is five different calls, and a missing title is none. */
function failureToolName(title: string | undefined): string | null {
  const text = (title ?? "").trim().replace(/^running\s+/i, "");
  if (!text || NAMELESS_TITLE.test(text)) return null;
  return text.split(/[\s/]/, 1)[0] ?? null;
}

/** Never carrying what the tool printed: the digest proves it failed the same way, the model already saw the error. */
function failureNote(tool: string, streak: number): string {
  return `[SanRemes: ${tool} has failed the same way ${streak} times in a row. Switch to a different tool, provider, or the built-in browser — do not call ${tool} again on this path — or stop and report what is blocking.]`;
}

function failureCause(tool: string, streak: number): string {
  return `${tool} failed the same way ${streak} times in a row — the turn was stopped`;
}

/** Never carrying what the tool returned: the digest proves the result is the same, the model already saw it. */
function successNote(call: CountedCall, streak: number): string {
  return `[SanRemes: this exact call has succeeded with the same result ${streak} times in a row: ${quoted(call)}. Repeating it will not find anything new — change approach, or stop and report what you verified so far.]`;
}

function successCause(call: CountedCall, streak: number): string {
  return `the same call succeeded with the same result ${streak} times in a row: ${quoted(call)} — the turn was stopped before it ran again`;
}

/** Counts only, never what any call returned. */
function budgetNote(count: number, max: number): string {
  return `[SanRemes: this turn has started ${count} tool calls, close to its ${max}-call limit. Stop starting new calls; write the consolidated answer now with what you verified so far and what is still unknown.]`;
}

function budgetCause(count: number, max: number): string {
  return `this turn started ${count} tool calls, past its ${max}-call limit — the turn was stopped`;
}

export function createLoopGuard(deps: LoopGuardDeps): LoopGuard {
  const repeats = new RepeatDetector({ thresholds: NOTICE_AT, maxKeysPerThread: MAX_CALLS_PER_TURN });
  const streaks = new RepeatStreak<CountedCall>({ maxPending: MAX_CALLS_PER_TURN });
  /** Same tool, same failure, whatever the arguments: a search or a read failing the same way on different inputs. */
  const failures = new RepeatStreak<CountedCall>({ maxPending: MAX_CALLS_PER_TURN });
  /** The exact call, for the start of a third identical failure: it never runs. */
  const exactFailures = new RepeatStreak<CountedCall>({ maxPending: MAX_CALLS_PER_TURN });
  /** The exact lookup, for the start of a third identical success with the same result: it never runs. */
  const exactSuccesses = new RepeatStreak<CountedCall>({ maxPending: MAX_CALLS_PER_TURN });
  /** Calls that run no command started this turn, for the per-turn budget. */
  const toolCounts = new Map<string, number>();
  const acted = new Map<string, { stopped: boolean; steered: Set<string> }>();
  const turnOf = new Map<string, string>();
  const log = (what: string, threadId: string, streak: number) =>
    (deps.log ?? console.info)(`[loop-guard] ${what}: thread=${threadId} failures-in-a-row=${streak}`);

  const startOver = (threadId: string) => {
    streaks.settle(threadId);
    failures.settle(threadId);
    exactFailures.settle(threadId);
    exactSuccesses.settle(threadId);
    toolCounts.delete(threadId);
    acted.delete(threadId);
  };

  const settle = (threadId: string) => {
    repeats.settle(threadId);
    startOver(threadId);
    turnOf.delete(threadId);
  };

  const steer = (threadId: string, note: string, streak: number) => {
    // One attempt: an indeterminate or failed steer may have been delivered, and a second could land twice.
    try {
      void Promise.resolve(deps.steer(threadId, note)).then(
        (outcome) => log(outcome === "steered" ? "steer sent" : `steer ${outcome}`, threadId, streak),
        () => log("steer rejected", threadId, streak),
      );
    } catch {
      log("steer rejected", threadId, streak);
    }
  };

  const stop = (threadId: string, cause: string, streak: number) => {
    let stopping: Promise<unknown>;
    try {
      stopping = Promise.resolve(deps.interrupt(threadId, cause));
    } catch {
      return log("stop not sent", threadId, streak);
    }
    log("stop sent", threadId, streak);
    // Last row, so Retry belongs to it, and written before the engine answers.
    deps.append(threadId, failedTurnTool(cause));
    // One stop per turn; an engine that ignores it runs on, as after the person's Stop.
    void stopping.catch(() => log("stop rejected", threadId, streak));
  };

  const act = (threadId: string, call: CountedCall, streak: number, settings: LoopGuardSettings) => {
    const { stopAt } = settings;
    if (streak < Math.min(settings.steerAt, stopAt ?? settings.steerAt)) return;
    let turn = acted.get(threadId);
    if (turn?.stopped || !deps.live(threadId) || deps.waiting(threadId)) return;
    if (!turn) acted.set(threadId, (turn = { stopped: false, steered: new Set() }));
    // At or past: a streak that passed the mark while the turn was waiting is acted on after the wait.
    if (stopAt !== undefined && streak >= stopAt) {
      turn.stopped = true;
      stop(threadId, loopCause(quoted(call), streak), streak);
      return;
    }
    if (turn.steered.has(call.key) || turn.steered.size >= MAX_CALLS_PER_TURN || !deps.canSteer(threadId)) return;
    turn.steered.add(call.key);
    steer(threadId, loopNote(quoted(call), streak), streak);
  };

  /** Always on, whatever the shell setting says: a tool failing the same way is stuck, not waiting. One note per
   * tool per turn; the third identical failure stops the turn, and an exact repeat never starts a third time. */
  const actOnFailure = (threadId: string, tool: string, streak: number) => {
    if (streak < FAILURE_STEER_AT) return;
    let turn = acted.get(threadId);
    if (turn?.stopped || !deps.live(threadId) || deps.waiting(threadId)) return;
    if (!turn) acted.set(threadId, (turn = { stopped: false, steered: new Set() }));
    if (streak >= FAILURE_STOP_AT) {
      turn.stopped = true;
      stop(threadId, failureCause(tool, streak), streak);
      return;
    }
    const key = `failure:${tool}`;
    if (turn.steered.has(key) || turn.steered.size >= MAX_CALLS_PER_TURN || !deps.canSteer(threadId)) return;
    turn.steered.add(key);
    steer(threadId, failureNote(tool, streak), streak);
  };

  /** The exact call that already failed twice starts again: stop the turn before it fails a third time. */
  const stopExactRepeat = (threadId: string, call: CountedCall) => {
    const last = exactFailures.peek(threadId);
    if (!last || last.key !== call.key || last.streak < FAILURE_STEER_AT) return;
    let turn = acted.get(threadId);
    if (turn?.stopped || !deps.live(threadId) || deps.waiting(threadId)) return;
    if (!turn) acted.set(threadId, (turn = { stopped: false, steered: new Set() }));
    turn.stopped = true;
    stop(threadId, `the same call failed the same way ${last.streak} times in a row: ${quoted(call)} — the turn was stopped before it ran again`, last.streak);
  };

  /** Always on, whatever the shell setting says: a lookup returning the same result is not finding anything new.
   * One note per call per turn; the third identical success never starts. */
  const actOnSuccess = (threadId: string, call: CountedCall, streak: number) => {
    if (streak < SUCCESS_STEER_AT) return;
    let turn = acted.get(threadId);
    if (turn?.stopped || !deps.live(threadId) || deps.waiting(threadId)) return;
    if (!turn) acted.set(threadId, (turn = { stopped: false, steered: new Set() }));
    const key = `success:${call.key}`;
    if (turn.steered.has(key) || turn.steered.size >= MAX_CALLS_PER_TURN || !deps.canSteer(threadId)) return;
    turn.steered.add(key);
    steer(threadId, successNote(call, streak), streak);
  };

  /** The exact lookup that already succeeded twice with the same result starts again: stop the turn before it runs. */
  const stopExactSuccess = (threadId: string, call: CountedCall) => {
    const last = exactSuccesses.peek(threadId);
    if (!last || last.key !== call.key || last.streak < SUCCESS_STEER_AT) return;
    let turn = acted.get(threadId);
    if (turn?.stopped || !deps.live(threadId) || deps.waiting(threadId)) return;
    if (!turn) acted.set(threadId, (turn = { stopped: false, steered: new Set() }));
    turn.stopped = true;
    stop(threadId, successCause(call, last.streak), last.streak);
  };

  /** Always on for a turn a person is watching: the budget is the backstop for a turn that keeps working without
   * ever repeating one call. One warning per turn, twenty calls before the limit; at the limit the turn stops. */
  const actOnBudget = (threadId: string, count: number, settings: LoopGuardSettings) => {
    const max = settings.maxToolsPerTurn;
    if (max === undefined) return;
    let turn = acted.get(threadId);
    if (turn?.stopped || !deps.live(threadId) || deps.waiting(threadId)) return;
    if (!turn) acted.set(threadId, (turn = { stopped: false, steered: new Set() }));
    if (count >= max) {
      turn.stopped = true;
      stop(threadId, budgetCause(count, max), count);
      return;
    }
    if (max <= BUDGET_STEER_BEFORE || count < max - BUDGET_STEER_BEFORE) return;
    if (turn.steered.has("budget") || turn.steered.size >= MAX_CALLS_PER_TURN || !deps.canSteer(threadId)) return;
    turn.steered.add("budget");
    steer(threadId, budgetNote(count, max), count);
  };

  const onEvent = (event: RuntimeEvent) => {
    const { threadId } = event;
    if (event.type === "turn.completed" || event.type === "session.exited") return settle(threadId);
    // A turn's end does not always reach this fold, so a turn's start is a fence too.
    if (event.type === "turn.started") {
      startOver(threadId);
      if (event.turnId === undefined) turnOf.delete(threadId);
      else turnOf.set(threadId, event.turnId);
      return;
    }

    const counted = countedCall(event);
    if (counted) {
      const { threshold } = repeats.record(threadId, counted.key);
      if (threshold) {
        const { tool, args } = counted;
        deps.append(threadId, { name: `Same call repeated ${threshold}× — ${tool}: ${args.slice(0, 80)}${args.length > 80 ? "…" : ""} — it may be stuck`, ok: false });
      }
    }

    if ((event.type !== "item.started" && event.type !== "item.completed") || event.itemType !== "tool") return;
    if (event.turnId !== undefined && turnOf.get(threadId) !== event.turnId) {
      startOver(threadId);
      turnOf.set(threadId, event.turnId);
    }
    if (event.type === "item.started") {
      const settings = deps.settings(threadId);
      // Nothing is tracked while off, so a streak never spans commands the guard did not see.
      if (!settings.enabled) streaks.settle(threadId);
      const call = shellCall(event);
      if (call !== undefined) {
        // A shell command: the shell streak only, never the failure one.
        streaks.started(threadId, event.itemId, call);
        return;
      }
      // A call that runs no command: the budget counts it — shell commands have their own guard, and a wait that
      // fails until ready must never be stopped by this one.
      const started = (toolCounts.get(threadId) ?? 0) + 1;
      toolCounts.set(threadId, started);
      actOnBudget(threadId, started, settings);
      // A call that runs no command: the failure streaks, by tool and by exact call.
      const tool = failureToolName(event.title);
      if (tool !== null) failures.started(threadId, event.itemId, { key: `failure:${tool}`, tool, args: "" });
      else failures.started(threadId, event.itemId, null);
      if (counted !== null) {
        stopExactRepeat(threadId, counted);
        exactFailures.started(threadId, event.itemId, counted);
      } else exactFailures.started(threadId, event.itemId, null);
      // A lookup returning the same result twice: the success streak, by exact call, network tools only — a read
      // or a scroll repeats for good reasons, and only a lookup that finds nothing new is a loop.
      const lookup = tool !== null && classifyTool(tool) === "network" ? exactLookupCall(event) : null;
      if (lookup !== null) {
        stopExactSuccess(threadId, lookup);
        exactSuccesses.started(threadId, event.itemId, lookup);
      } else exactSuccesses.started(threadId, event.itemId, null);
      return;
    }
    const digest = failureDigest(event.ok, event.output);
    const settings = deps.settings(threadId);
    // Nothing is tracked while off, so a streak never spans commands the guard did not see.
    if (!settings.enabled) streaks.settle(threadId);
    else {
      const run = streaks.completed(threadId, event.itemId, digest);
      if (run) act(threadId, run.call, run.streak, settings);
    }
    const failed = failures.completed(threadId, event.itemId, digest);
    if (failed) actOnFailure(threadId, failed.call.tool, failed.streak);
    exactFailures.completed(threadId, event.itemId, digest);
    const succeeded = exactSuccesses.completed(threadId, event.itemId, successDigest(event.ok, event.output));
    if (succeeded) actOnSuccess(threadId, succeeded.call, succeeded.streak);
  };

  return { onEvent, settle };
}
