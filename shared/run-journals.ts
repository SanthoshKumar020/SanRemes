/** A run journal: one routine or agent run, step by step, stored per run so it
 * can be read back later and replayed. A step is one tool call: what ran, with
 * what input, what it returned, how long it took, and tokens or cost when the
 * run reported them. */

export type RunJournalStepKind = "read" | "local" | "external";

export type RunJournalStepOutcome = "ran" | "failed" | "denied" | "running";

export interface RunJournalStep {
  index: number;
  at: string;
  turnId?: string;
  tool: string;
  label: string;
  kind: RunJournalStepKind;
  input?: string;
  output?: string;
  durationMs?: number;
  outcome: RunJournalStepOutcome;
  tokens?: number;
  requestId?: string;
}

export type RunJournalSource = "routine" | "turn";

export type RunJournalOutcome = "completed" | "failed" | "partial";

export interface RunJournalUsage {
  input: number;
  output: number;
  cachedInput?: number;
  costUsd: number | null;
}

export interface RunJournalDiff {
  comparedAt: string;
  stepsCompared: number;
  matched: number;
  missing: Array<{ index: number; tool: string }>;
  added: Array<{ index: number; tool: string }>;
  changed: Array<{ index: number; tool: string; detail: string }>;
}

export interface RunJournalReplay {
  threadId: string;
  startedAt: string;
  status: "running" | "done" | "failed";
  finishedAt?: string;
  diff?: RunJournalDiff;
}

export interface RunJournal {
  id: string;
  source: RunJournalSource;
  botId: string;
  botName?: string;
  threadId: string;
  title: string;
  runId?: string;
  routineId?: string;
  triggerSource?: string;
  startedAt: string;
  endedAt?: string;
  outcome: RunJournalOutcome;
  partial?: boolean;
  steps: RunJournalStep[];
  usage?: RunJournalUsage;
  output?: string;
  error?: string;
  replay?: RunJournalReplay;
  recordedAt: string;
}

export interface RunJournalSummary {
  id: string;
  source: RunJournalSource;
  botId: string;
  botName?: string;
  threadId: string;
  title: string;
  runId?: string;
  routineId?: string;
  startedAt: string;
  endedAt?: string;
  outcome: RunJournalOutcome;
  partial?: boolean;
  stepCount: number;
  recordedAt: string;
  recorded: true;
}

export interface UnrecordedRunRow {
  id: string;
  source: RunJournalSource;
  botId: string;
  botName?: string;
  threadId: string;
  title: string;
  runId: string;
  routineId: string;
  startedAt: string;
  endedAt?: string;
  outcome: RunJournalOutcome;
  stepCount: 0;
  recordedAt: string;
  recorded: false;
}

export type RunJournalListRow = RunJournalSummary | UnrecordedRunRow;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isKind = (value: unknown): value is RunJournalStepKind =>
  value === "read" || value === "local" || value === "external";

const isStepOutcome = (value: unknown): value is RunJournalStepOutcome =>
  value === "ran" || value === "failed" || value === "denied" || value === "running";

const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value ? value : undefined;

const asNumber = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

/** A stored step, or null when a field is out of shape: one bad step never
 * drops the journal that holds it. */
export function parseRunJournalStep(value: unknown): RunJournalStep | null {
  if (!isRecord(value)) return null;
  const index = asNumber(value.index);
  const at = asString(value.at);
  const tool = asString(value.tool);
  const label = asString(value.label);
  const outcome = value.outcome;
  if (index === undefined || !Number.isInteger(index) || index < 0) return null;
  if (!at || !tool || !label || !isStepOutcome(outcome)) return null;
  const kind = isKind(value.kind) ? value.kind : "external";
  const turnId = asString(value.turnId);
  const input = asString(value.input);
  const output = asString(value.output);
  const durationMs = asNumber(value.durationMs);
  const tokens = asNumber(value.tokens);
  const requestId = asString(value.requestId);
  return {
    index,
    at,
    ...(turnId ? { turnId } : {}),
    tool,
    label,
    kind,
    ...(input !== undefined ? { input } : {}),
    ...(output !== undefined ? { output } : {}),
    ...(durationMs !== undefined ? { durationMs } : {}),
    outcome,
    ...(tokens !== undefined ? { tokens } : {}),
    ...(requestId ? { requestId } : {}),
  };
}

const isSource = (value: unknown): value is RunJournalSource =>
  value === "routine" || value === "turn";

const isOutcome = (value: unknown): value is RunJournalOutcome =>
  value === "completed" || value === "failed" || value === "partial";

function parseUsage(value: unknown): RunJournalUsage | undefined {
  if (!isRecord(value)) return undefined;
  const input = asNumber(value.input);
  const output = asNumber(value.output);
  if (input === undefined || output === undefined) return undefined;
  const cachedInput = asNumber(value.cachedInput);
  const costUsd = value.costUsd === null ? null : asNumber(value.costUsd);
  if (costUsd === undefined) return undefined;
  return { input, output, ...(cachedInput !== undefined ? { cachedInput } : {}), costUsd };
}

function parseDiff(value: unknown): RunJournalDiff | undefined {
  if (!isRecord(value)) return undefined;
  const comparedAt = asString(value.comparedAt);
  const stepsCompared = asNumber(value.stepsCompared);
  const matched = asNumber(value.matched);
  if (!comparedAt || stepsCompared === undefined || matched === undefined) return undefined;
  const entries = (field: unknown): Array<{ index: number; tool: string }> => {
    if (!Array.isArray(field)) return [];
    const out: Array<{ index: number; tool: string }> = [];
    for (const entry of field) {
      if (!isRecord(entry)) continue;
      const index = asNumber(entry.index);
      const tool = asString(entry.tool);
      if (index !== undefined && tool) out.push({ index, tool });
    }
    return out;
  };
  const changed: RunJournalDiff["changed"] = [];
  if (Array.isArray(value.changed)) {
    for (const entry of value.changed) {
      if (!isRecord(entry)) continue;
      const index = asNumber(entry.index);
      const tool = asString(entry.tool);
      const detail = asString(entry.detail);
      if (index !== undefined && tool && detail) changed.push({ index, tool, detail });
    }
  }
  return { comparedAt, stepsCompared, matched, missing: entries(value.missing), added: entries(value.added), changed };
}

function parseReplay(value: unknown): RunJournalReplay | undefined {
  if (!isRecord(value)) return undefined;
  const threadId = asString(value.threadId);
  const startedAt = asString(value.startedAt);
  const status = value.status;
  if (!threadId || !startedAt || (status !== "running" && status !== "done" && status !== "failed")) return undefined;
  const finishedAt = asString(value.finishedAt);
  return {
    threadId,
    startedAt,
    status,
    ...(finishedAt ? { finishedAt } : {}),
    ...(parseDiff(value.diff) ? { diff: parseDiff(value.diff) } : {}),
  };
}

/** A stored journal, or null when a required field is out of shape. */
export function parseRunJournal(value: unknown): RunJournal | null {
  if (!isRecord(value)) return null;
  const id = asString(value.id);
  const source = value.source;
  const botId = asString(value.botId);
  const threadId = asString(value.threadId);
  const title = asString(value.title);
  const startedAt = asString(value.startedAt);
  const outcome = value.outcome;
  const recordedAt = asString(value.recordedAt);
  if (!id || !isSource(source) || !botId || !threadId || !title || !startedAt || !isOutcome(outcome) || !recordedAt) return null;
  if (!Array.isArray(value.steps)) return null;
  const steps = value.steps.map(parseRunJournalStep).filter((step): step is RunJournalStep => step !== null);
  const botName = asString(value.botName);
  const runId = asString(value.runId);
  const routineId = asString(value.routineId);
  const triggerSource = asString(value.triggerSource);
  const endedAt = asString(value.endedAt);
  const output = asString(value.output);
  const error = asString(value.error);
  return {
    id,
    source,
    botId,
    ...(botName ? { botName } : {}),
    threadId,
    title,
    ...(runId ? { runId } : {}),
    ...(routineId ? { routineId } : {}),
    ...(triggerSource ? { triggerSource } : {}),
    startedAt,
    ...(endedAt ? { endedAt } : {}),
    outcome,
    ...(value.partial === true ? { partial: true } : {}),
    steps,
    ...(parseUsage(value.usage) ? { usage: parseUsage(value.usage) } : {}),
    ...(output !== undefined ? { output } : {}),
    ...(error !== undefined ? { error } : {}),
    ...(parseReplay(value.replay) ? { replay: parseReplay(value.replay) } : {}),
    recordedAt,
  };
}

/** A list row for a stored journal, or null when a required field is out of shape. */
export function parseRunJournalSummary(value: unknown): RunJournalSummary | null {
  if (!isRecord(value)) return null;
  const id = asString(value.id);
  const source = value.source;
  const botId = asString(value.botId);
  const threadId = asString(value.threadId);
  const title = asString(value.title);
  const startedAt = asString(value.startedAt);
  const outcome = value.outcome;
  const recordedAt = asString(value.recordedAt);
  const stepCount = asNumber(value.stepCount);
  if (!id || !isSource(source) || !botId || !threadId || !title || !startedAt || !isOutcome(outcome) || !recordedAt) return null;
  if (stepCount === undefined || !Number.isInteger(stepCount) || stepCount < 0) return null;
  if (value.recorded !== true) return null;
  const botName = asString(value.botName);
  const runId = asString(value.runId);
  const routineId = asString(value.routineId);
  const endedAt = asString(value.endedAt);
  return {
    id,
    source,
    botId,
    ...(botName ? { botName } : {}),
    threadId,
    title,
    ...(runId ? { runId } : {}),
    ...(routineId ? { routineId } : {}),
    startedAt,
    ...(endedAt ? { endedAt } : {}),
    outcome,
    ...(value.partial === true ? { partial: true } : {}),
    stepCount,
    recordedAt,
    recorded: true,
  };
}

/** A list row for a routine run not journaled yet, or null when a required field is out of shape. */
export function parseUnrecordedRunRow(value: unknown): UnrecordedRunRow | null {
  if (!isRecord(value) || value.recorded !== false) return null;
  const parsed = parseRunJournalSummary({ ...value, recorded: true, stepCount: 0 });
  if (!parsed) return null;
  const runId = asString(value.runId);
  const routineId = asString(value.routineId);
  if (!runId || !routineId) return null;
  return { ...parsed, runId, routineId, stepCount: 0, recorded: false };
}

/** Any row the journal list returns, or null when it is out of shape. */
export function parseRunJournalListRow(value: unknown): RunJournalListRow | null {
  if (!isRecord(value)) return null;
  return value.recorded === false ? parseUnrecordedRunRow(value) : parseRunJournalSummary(value);
}

/** The list row for a stored journal: the journal without its steps. */
export function journalSummary(journal: RunJournal): RunJournalSummary {
  return {
    id: journal.id,
    source: journal.source,
    botId: journal.botId,
    ...(journal.botName ? { botName: journal.botName } : {}),
    threadId: journal.threadId,
    title: journal.title,
    ...(journal.runId ? { runId: journal.runId } : {}),
    ...(journal.routineId ? { routineId: journal.routineId } : {}),
    startedAt: journal.startedAt,
    ...(journal.endedAt ? { endedAt: journal.endedAt } : {}),
    outcome: journal.outcome,
    ...(journal.partial ? { partial: true } : {}),
    stepCount: journal.steps.length,
    recordedAt: journal.recordedAt,
    recorded: true,
  };
}
