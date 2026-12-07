// Run journals: a stored, step-by-step record of one routine or agent run,
// built from the thread events the run already wrote, so nothing new is
// recorded while a turn runs. A journal is one JSON file per run under
// <data>/run-journals, listed newest first, and replay starts a normal,
// governed turn that re-runs the recorded steps in the same thread.
import { mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import type { RuntimeEvent } from "./contracts.ts";
import { DATA_DIR, EVENTS_DIR } from "./config.ts";
import { writeFileAtomic } from "./atomic.ts";
import { describeTool } from "./activity.ts";
import { bridgedCallName } from "./agents-bridge-names.ts";
import { isReadOnlyAgentTool } from "./agent-tool-policy.ts";
import { isRuntimeEvent, readRecentLines } from "./thread-events.ts";
import type { RoutineRun } from "./routines.ts";
import {
  journalSummary,
  parseRunJournal,
  type RunJournal,
  type RunJournalDiff,
  type RunJournalStep,
  type RunJournalStepKind,
  type RunJournalSummary,
  type RunJournalUsage,
} from "../shared/run-journals.ts";

export const RUN_JOURNALS_DIRNAME = "run-journals";
export const MAX_JOURNALS = 200;
export const MAX_JOURNAL_STEPS = 500;
const MAX_TEXT_CHARS = 2_000;
const EVENT_LIMIT = 2_000;

const JOURNAL_ID = /^[A-Za-z0-9][\w-]{0,127}$/;

function bounded(value: string | undefined, max: number = MAX_TEXT_CHARS): string | undefined {
  if (value === undefined) return undefined;
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

const READ_TOOLS: ReadonlySet<string> = new Set([
  "Read",
  "Glob",
  "Grep",
  "LS",
  "WebSearch",
  "WebFetch",
  "TodoWrite",
  "AskUserQuestion",
]);

const LOCAL_TOOLS: ReadonlySet<string> = new Set([
  "Write",
  "Edit",
  "MultiEdit",
  "Bash",
  "Skill",
  "Task",
  "Agent",
]);

/** What a replayed step may change. Read-only tools only look; local tools
 * change this machine; anything else can reach outside it, so a replay treats
 * it as outside-world work. The kind is a label and a replay hint, never a
 * permission: every replayed step still goes through the turn's normal
 * approval path. */
export function classifyJournalStep(tool: string): RunJournalStepKind {
  if (READ_TOOLS.has(tool) || isReadOnlyAgentTool(tool)) return "read";
  if (LOCAL_TOOLS.has(tool) || tool.startsWith("mcp__computer")) return "local";
  return "external";
}

interface StartedStep {
  atMs: number;
  step: RunJournalStep;
}

export interface BuiltSteps {
  steps: RunJournalStep[];
  usage?: RunJournalUsage;
  partial: boolean;
}

/** Tool steps from a thread's runtime events, oldest first. `turnId` keeps
 * one turn; `sinceMs`/`untilMs` keep one run's window of a shared thread.
 * A step whose completion never arrived stays `running` and marks the build
 * partial, as does an event file read that started mid-history. */
export function buildJournalSteps(
  events: readonly RuntimeEvent[],
  options: { turnId?: string; sinceMs?: number; untilMs?: number; truncated?: boolean } = {},
): BuiltSteps {
  const { turnId, sinceMs, untilMs } = options;
  const inWindow = (at: string): boolean => {
    const ms = Date.parse(at);
    if (Number.isNaN(ms)) return false;
    if (sinceMs !== undefined && ms < sinceMs) return false;
    if (untilMs !== undefined && ms > untilMs) return false;
    return true;
  };
  const started = new Map<string, StartedStep>();
  const resolutions = new Map<string, "allow" | "deny" | "answer">();
  const steps: RunJournalStep[] = [];
  let input = 0;
  let output = 0;
  let cachedInput = 0;
  let cost: number | null = null;
  let sawTurnCompleted = false;
  for (const event of events) {
    if (!inWindow(event.createdAt)) continue;
    if (turnId !== undefined && event.turnId !== turnId) continue;
    if (event.type === "turn.completed") {
      sawTurnCompleted = true;
      if (event.usage) {
        input += event.usage.input;
        output += event.usage.output;
        cachedInput += event.usage.cachedInput ?? 0;
      }
      if (typeof event.cost === "number") cost = (cost ?? 0) + event.cost;
      continue;
    }
    if (event.type === "request.resolved") {
      if (event.requestId) resolutions.set(event.requestId, event.behavior);
      continue;
    }
    if (event.type === "request.opened") continue;
    if (event.type !== "item.started" && event.type !== "item.completed" && event.type !== "item.updated") continue;
    if (event.itemType !== "tool") continue;
    const key = JSON.stringify([event.turnId ?? "", event.itemId ?? event.eventId]);
    if (event.type === "item.started") {
      const tool = bridgedCallName(event.title ?? "unknown", event.input, { serverNamed: true });
      const { label } = describeTool(tool, event.input);
      const step: RunJournalStep = {
        index: steps.length,
        at: event.createdAt,
        ...(event.turnId ? { turnId: event.turnId } : {}),
        tool,
        label,
        kind: classifyJournalStep(tool),
        ...(bounded(event.input) !== undefined ? { input: bounded(event.input) } : {}),
        outcome: "running",
        ...(event.requestId ? { requestId: event.requestId } : {}),
      };
      started.set(key, { atMs: Date.parse(event.createdAt), step });
      steps.push(step);
    } else if (event.type === "item.completed") {
      const found = started.get(key);
      if (!found) continue;
      found.step.outcome = event.ok ? "ran" : "failed";
      const doneMs = Date.parse(event.createdAt);
      if (!Number.isNaN(found.atMs) && !Number.isNaN(doneMs) && doneMs >= found.atMs) found.step.durationMs = doneMs - found.atMs;
      const out = bounded(event.output);
      if (out !== undefined) found.step.output = out;
    } else if (event.type === "item.updated") {
      const found = started.get(key);
      if (found && typeof event.tokens === "number") found.step.tokens = (found.step.tokens ?? 0) + event.tokens;
    }
  }
  for (const step of steps) {
    if (step.outcome !== "running" || !step.requestId) continue;
    if (resolutions.get(step.requestId) === "deny") step.outcome = "denied";
  }
  const partial = options.truncated === true || steps.some((step) => step.outcome === "running") || !sawTurnCompleted;
  const usage: RunJournalUsage | undefined = sawTurnCompleted
    ? { input, output, ...(cachedInput > 0 ? { cachedInput } : {}), costUsd: cost }
    : undefined;
  return { steps: steps.slice(0, MAX_JOURNAL_STEPS), ...(usage ? { usage } : {}), partial };
}

/** The prompt a replay turn starts with: the recorded steps, in order, with
 * their inputs, so the run re-does the same work. Steps that touch the
 * outside world are named as needing the person's approval, as usual: the
 * turn is a normal governed turn, and nothing in a replay is auto-approved. */
export function replayPrompt(journal: RunJournal): string {
  const lines = journal.steps.map((step) => {
    const needsApproval = step.kind === "external" ? " (needs your approval as usual)" : "";
    const input = step.input ? `: ${step.input}` : "";
    return `${step.index + 1}. ${step.tool}${input}${needsApproval}`;
  });
  return [
    `Replay this recorded run, step by step, in order: ${journal.title}.`,
    ...lines,
    "Re-run each step with the same inputs. If a step's outcome differs from the recording, say so instead of silently moving on. Steps that touch the outside world need the person's approval through the normal approval cards, as usual.",
  ].join("\n");
}

/** How a replay's steps line up against the recording, by position: same
 * tool with the same outcome matches; anything else is reported, never
 * silently skipped. */
export function diffJournalSteps(original: readonly RunJournalStep[], replayed: readonly RunJournalStep[]): RunJournalDiff {
  const compared = Math.max(original.length, replayed.length);
  let matched = 0;
  const missing: RunJournalDiff["missing"] = [];
  const added: RunJournalDiff["added"] = [];
  const changed: RunJournalDiff["changed"] = [];
  for (let index = 0; index < compared; index += 1) {
    const before = original[index];
    const after = replayed[index];
    if (before && !after) {
      missing.push({ index, tool: before.tool });
    } else if (after && !before) {
      added.push({ index, tool: after.tool });
    } else if (before && after) {
      if (before.tool === after.tool && before.outcome === after.outcome) {
        matched += 1;
      } else {
        changed.push({
          index,
          tool: after.tool,
          detail: before.tool === after.tool
            ? `was ${before.outcome}, replayed as ${after.outcome}`
            : `was ${before.tool} (${before.outcome}), replayed as ${after.tool} (${after.outcome})`,
        });
      }
    }
  }
  return { comparedAt: new Date().toISOString(), stepsCompared: compared, matched, missing, added, changed };
}

function readThreadEvents(eventsDir: string, threadId: string): { events: RuntimeEvent[]; truncated: boolean } {
  const { lines, total } = readRecentLines(join(eventsDir, `${threadId}.ndjson`), EVENT_LIMIT, isRuntimeEvent);
  return { events: lines, truncated: total > lines.length };
}

export class RunJournalStore {
  private readonly dir: string;

  constructor(options: { dataDir?: string } = {}) {
    this.dir = join(options.dataDir ?? DATA_DIR, RUN_JOURNALS_DIRNAME);
  }

  list(): RunJournal[] {
    let names: string[] = [];
    try {
      names = readdirSync(this.dir);
    } catch {
      return [];
    }
    const journals: RunJournal[] = [];
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      try {
        const journal = parseRunJournal(JSON.parse(readFileSync(join(this.dir, name), "utf8")));
        if (journal) journals.push(journal);
      } catch {
        continue;
      }
    }
    journals.sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0));
    return journals;
  }

  summaries(): RunJournalSummary[] {
    return this.list().map(journalSummary);
  }

  get(id: string): RunJournal | null {
    if (!JOURNAL_ID.test(id)) return null;
    try {
      return parseRunJournal(JSON.parse(readFileSync(join(this.dir, `${id}.json`), "utf8")));
    } catch {
      return null;
    }
  }

  save(journal: RunJournal): RunJournal {
    mkdirSync(this.dir, { recursive: true });
    writeFileAtomic(join(this.dir, `${journal.id}.json`), `${JSON.stringify(journal, null, 2)}\n`);
    this.evictExcept(journal.id);
    return journal;
  }

  delete(id: string): boolean {
    if (!JOURNAL_ID.test(id)) return false;
    try {
      rmSync(join(this.dir, `${id}.json`), { force: true });
      return true;
    } catch {
      return false;
    }
  }

  private evictExcept(keepId: string): void {
    const journals = this.list().filter((journal) => journal.id !== keepId);
    const excess = journals.length + 1 - MAX_JOURNALS;
    if (excess <= 0) return;
    const oldest = [...journals].sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : a.recordedAt > b.recordedAt ? 1 : 0));
    for (const journal of oldest.slice(0, excess)) {
      try {
        rmSync(join(this.dir, `${journal.id}.json`), { force: true });
      } catch {
        continue;
      }
    }
  }
}

export interface RunJournalRecorder {
  record(run: RoutineRun, turnId?: string): RunJournal | null;
  recordTurn(input: {
    botId: string;
    botName?: string;
    threadId: string;
    turnId?: string;
    title: string;
    triggerSource?: string;
  }): RunJournal | null;
}

/** Records journals from the thread events a run already wrote. Recording is
 * idempotent: a run already journaled keeps its journal, replay included. */
export function createRunJournalRecorder(options: { dataDir?: string; eventsDir?: string; now?: () => number } = {}): RunJournalRecorder {
  const store = new RunJournalStore({ dataDir: options.dataDir });
  const eventsDir = options.eventsDir ?? EVENTS_DIR;
  const now = options.now ?? Date.now;

  const build = (input: {
    id: string;
    source: RunJournal["source"];
    botId: string;
    botName?: string;
    threadId: string;
    title: string;
    runId?: string;
    routineId?: string;
    triggerSource?: string;
    startedAt: string;
    endedAt?: string;
    outcome: RunJournal["outcome"];
    output?: string;
    error?: string;
    turnId?: string;
    sinceMs?: number;
    untilMs?: number;
  }): RunJournal | null => {
    const { events, truncated } = readThreadEvents(eventsDir, input.threadId);
    if (events.length === 0) return null;
    const built = buildJournalSteps(events, { turnId: input.turnId, sinceMs: input.sinceMs, untilMs: input.untilMs, truncated });
    if (built.steps.length === 0 && !built.usage) return null;
    const recordedAt = new Date(now()).toISOString();
    return store.save({
      id: input.id,
      source: input.source,
      botId: input.botId,
      ...(input.botName ? { botName: input.botName } : {}),
      threadId: input.threadId,
      title: input.title,
      ...(input.runId ? { runId: input.runId } : {}),
      ...(input.routineId ? { routineId: input.routineId } : {}),
      ...(input.triggerSource ? { triggerSource: input.triggerSource } : {}),
      startedAt: input.startedAt,
      ...(input.endedAt ? { endedAt: input.endedAt } : {}),
      outcome: built.partial && input.outcome === "completed" ? "partial" : input.outcome,
      ...(built.partial ? { partial: true } : {}),
      steps: built.steps,
      ...(built.usage ? { usage: built.usage } : {}),
      ...(input.output ? { output: bounded(input.output) } : {}),
      ...(input.error ? { error: bounded(input.error) } : {}),
      recordedAt,
    });
  };

  return {
    record(run: RoutineRun, turnId?: string): RunJournal | null {
      if (!run.threadId) return null;
      const id = `run-${run.id}`;
      const existing = store.get(id);
      if (existing) return existing;
      const startedMs = run.startedAt ?? run.createdAt;
      return build({
        id,
        source: "routine",
        botId: run.botId,
        threadId: run.threadId,
        title: run.routineName,
        runId: run.id,
        routineId: run.routineId,
        triggerSource: run.triggerSource,
        startedAt: new Date(startedMs).toISOString(),
        ...(run.finishedAt ? { endedAt: new Date(run.finishedAt).toISOString() } : { endedAt: new Date(now()).toISOString() }),
        outcome: run.status === "failed" ? "failed" : "completed",
        ...(run.output ? { output: run.output } : {}),
        ...(run.error ? { error: run.error } : {}),
        ...(turnId ? { turnId } : {}),
        sinceMs: startedMs,
        ...(run.finishedAt ? { untilMs: run.finishedAt } : {}),
      });
    },

    recordTurn(input: {
      botId: string;
      botName?: string;
      threadId: string;
      turnId?: string;
      title: string;
      triggerSource?: string;
    }): RunJournal | null {
      const { events } = readThreadEvents(eventsDir, input.threadId);
      let turnId = input.turnId;
      let startedAt: string | undefined;
      if (!turnId) {
        const completed = [...events].reverse().find((event) => event.type === "turn.completed");
        if (!completed?.turnId) return null;
        turnId = completed.turnId;
      }
      const started = events.find((event) => event.type === "turn.started" && event.turnId === turnId);
      startedAt = started?.createdAt;
      const id = `turn-${turnId}`;
      const existing = store.get(id);
      if (existing) return existing;
      const completed = [...events].reverse().find(
        (event): event is Extract<RuntimeEvent, { type: "turn.completed" }> => event.type === "turn.completed" && event.turnId === turnId,
      );
      return build({
        id,
        source: "turn",
        botId: input.botId,
        ...(input.botName ? { botName: input.botName } : {}),
        threadId: input.threadId,
        title: input.title,
        triggerSource: input.triggerSource,
        startedAt: startedAt ?? new Date(now()).toISOString(),
        ...(completed ? { endedAt: completed.createdAt } : {}),
        outcome: completed ? (completed.ok ? "completed" : "failed") : "partial",
        turnId,
      });
    },
  };
}

export type JournalReplayStarter = (journal: RunJournal) => Promise<{ started: boolean; threadId?: string; reason?: string }>;

/** The replay entry point for the server wiring: a replay is a normal turn in
 * the run's own thread, started with the recorded steps as its prompt. It
 * carries no automation flags, so it is governed exactly like a turn the
 * person started: approval cards appear as usual and nothing is
 * auto-approved. */
export function createJournalReplayStarter(
  startTurn: (botId: string, text: string, opts?: { threadId?: string }) => Promise<unknown> | unknown,
): JournalReplayStarter {
  return async (journal: RunJournal) => {
    try {
      await startTurn(journal.botId, replayPrompt(journal), { threadId: journal.threadId });
      return { started: true, threadId: journal.threadId };
    } catch (error) {
      return { started: false, reason: error instanceof Error ? error.message : "The replay could not start." };
    }
  };
}

/** The replay turn's steps, once its turn.completed event is on disk: the
 * first turn to complete in the thread after the replay started. */
export function replayStepsFromEvents(
  events: readonly RuntimeEvent[],
  replayStartedAt: string,
): { steps: RunJournalStep[]; status: "done" | "failed" } | null {
  const startedMs = Date.parse(replayStartedAt);
  if (Number.isNaN(startedMs)) return null;
  const completed = events.find(
    (event): event is Extract<RuntimeEvent, { type: "turn.completed" }> =>
      event.type === "turn.completed" && Date.parse(event.createdAt) >= startedMs && event.turnId !== undefined,
  );
  if (!completed?.turnId) return null;
  const built = buildJournalSteps(events, { turnId: completed.turnId });
  return { steps: built.steps, status: completed.ok ? "done" : "failed" };
}

export function readReplayEvents(eventsDir: string, threadId: string): RuntimeEvent[] {
  return readThreadEvents(eventsDir, threadId).events;
}
