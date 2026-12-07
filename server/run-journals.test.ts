import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import type { RuntimeEvent } from "./contracts.ts";
import {
  buildJournalSteps,
  classifyJournalStep,
  createJournalReplayStarter,
  createRunJournalRecorder,
  diffJournalSteps,
  replayPrompt,
  replayStepsFromEvents,
  RunJournalStore,
} from "./run-journals.ts";
import type { RunJournalStep } from "../shared/run-journals.ts";

const event = (overrides: Record<string, unknown>): RuntimeEvent =>
  ({
    eventId: `e-${Math.random().toString(36).slice(2)}`,
    provider: "test",
    threadId: "thread-1",
    createdAt: "2026-12-06T10:00:00.000Z",
    ...overrides,
  }) as RuntimeEvent;

const toolEvents = (): RuntimeEvent[] => [
  event({ type: "turn.started", turnId: "turn-1", createdAt: "2026-12-06T10:00:00.000Z" }),
  event({ type: "item.started", itemType: "tool", turnId: "turn-1", itemId: "i1", title: "Read", input: '{"path":"a.txt"}', createdAt: "2026-12-06T10:00:01.000Z" }),
  event({ type: "item.updated", itemType: "tool", turnId: "turn-1", itemId: "i1", tokens: 12, createdAt: "2026-12-06T10:00:01.500Z" }),
  event({ type: "item.completed", itemType: "tool", turnId: "turn-1", itemId: "i1", ok: true, output: "hello", createdAt: "2026-12-06T10:00:02.500Z" }),
  event({ type: "item.started", itemType: "tool", turnId: "turn-1", itemId: "i2", title: "Bash", input: "ls", createdAt: "2026-12-06T10:00:03.000Z" }),
  event({ type: "item.completed", itemType: "tool", turnId: "turn-1", itemId: "i2", ok: false, createdAt: "2026-12-06T10:00:05.000Z" }),
  event({ type: "turn.completed", turnId: "turn-1", ok: true, usage: { input: 100, output: 50, cachedInput: 10 }, cost: 0.02, createdAt: "2026-12-06T10:00:06.000Z" }),
];

describe("classifyJournalStep", () => {
  it("reads are read, shell and files are local, sends are external", () => {
    expect(classifyJournalStep("Read")).toBe("read");
    expect(classifyJournalStep("WebFetch")).toBe("read");
    expect(classifyJournalStep("list_bots")).toBe("read");
    expect(classifyJournalStep("Bash")).toBe("local");
    expect(classifyJournalStep("Write")).toBe("local");
    expect(classifyJournalStep("mcp__computer__click")).toBe("local");
    expect(classifyJournalStep("GMAIL_SEND_EMAIL")).toBe("external");
    expect(classifyJournalStep("mcp__composio__GITHUB_CREATE_ISSUE")).toBe("external");
    expect(classifyJournalStep("something_unknown")).toBe("external");
  });
});

describe("buildJournalSteps", () => {
  it("pairs starts with completions, with duration, outcome and tokens", () => {
    const built = buildJournalSteps(toolEvents());
    expect(built.partial).toBe(false);
    expect(built.steps).toHaveLength(2);
    expect(built.steps[0]).toMatchObject({ tool: "Read", label: "Read a file", kind: "read", outcome: "ran", durationMs: 1500, tokens: 12, input: '{"path":"a.txt"}', output: "hello" });
    expect(built.steps[1]).toMatchObject({ tool: "Bash", kind: "local", outcome: "failed", durationMs: 2000 });
    expect(built.usage).toEqual({ input: 100, output: 50, cachedInput: 10, costUsd: 0.02 });
  });

  it("marks a step denied when its approval card was denied and it never ran", () => {
    const events = toolEvents();
    events.splice(4, 0,
      event({ type: "request.opened", requestType: "permission", tool: "Bash", summary: "Run ls", requestId: "req-1", createdAt: "2026-12-06T10:00:02.800Z" }),
      event({ type: "request.resolved", behavior: "deny", source: "user", requestId: "req-1", createdAt: "2026-12-06T10:00:02.900Z" }),
    );
    const denied = event({ type: "item.started", itemType: "tool", turnId: "turn-1", itemId: "i9", title: "Bash", input: "rm -rf", requestId: "req-1", createdAt: "2026-12-06T10:00:02.850Z" });
    events.splice(5, 0, denied);
    const built = buildJournalSteps(events);
    expect(built.steps.find((step) => step.tool === "Bash" && step.input === "rm -rf")?.outcome).toBe("denied");
  });

  it("is partial when a step never completes or no turn completed", () => {
    const events = toolEvents().slice(0, 3);
    expect(buildJournalSteps(events).partial).toBe(true);
    const noTurnEnd = toolEvents().filter((item) => item.type !== "turn.completed");
    expect(buildJournalSteps(noTurnEnd).partial).toBe(true);
    expect(buildJournalSteps(noTurnEnd).usage).toBeUndefined();
  });

  it("keeps one turn when asked", () => {
    const other = event({ type: "item.started", itemType: "tool", turnId: "turn-2", itemId: "i3", title: "Read", createdAt: "2026-12-06T10:01:00.000Z" });
    const built = buildJournalSteps([...toolEvents(), other], { turnId: "turn-1" });
    expect(built.steps).toHaveLength(2);
  });
});

describe("diffJournalSteps", () => {
  const step = (index: number, tool: string, outcome: RunJournalStep["outcome"]): RunJournalStep =>
    ({ index, at: "2026-12-06T10:00:00.000Z", tool, label: tool, kind: "read", outcome });

  it("matches identical runs and reports missing, added and changed steps", () => {
    const original = [step(0, "Read", "ran"), step(1, "Bash", "ran"), step(2, "Write", "ran")];
    expect(diffJournalSteps(original, original).matched).toBe(3);
    const replayed = [step(0, "Read", "ran"), step(1, "Bash", "failed"), step(2, "Write", "ran"), step(3, "Edit", "ran")];
    const diff = diffJournalSteps(original, replayed);
    expect(diff.matched).toBe(2);
    expect(diff.added).toEqual([{ index: 3, tool: "Edit" }]);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0]?.detail).toContain("failed");
    expect(diffJournalSteps(original, original.slice(0, 2)).missing).toEqual([{ index: 2, tool: "Write" }]);
  });
});

describe("replayPrompt", () => {
  it("lists the steps in order and names outside-world steps as needing approval", () => {
    const built = buildJournalSteps(toolEvents());
    const prompt = replayPrompt({
      id: "run-1", source: "routine", botId: "b1", threadId: "thread-1", title: "Morning check",
      startedAt: "2026-12-06T10:00:00.000Z", outcome: "completed", steps: built.steps, recordedAt: "2026-12-06T10:00:06.000Z",
    });
    expect(prompt).toContain("Replay this recorded run");
    expect(prompt).toContain("1. Read");
    expect(prompt).toContain("2. Bash");
    expect(prompt).toContain("approval");
  });
});

describe("RunJournalStore", () => {
  it("saves, lists newest first, gets and deletes", () => {
    const dir = mkdtempSync(join(tmpdir(), "journals-"));
    const store = new RunJournalStore({ dataDir: dir });
    const journal = (id: string, startedAt: string) => ({
      id, source: "routine" as const, botId: "b1", threadId: "t1", title: "Run", startedAt,
      outcome: "completed" as const, steps: [], recordedAt: startedAt,
    });
    store.save(journal("a", "2026-12-06T09:00:00.000Z"));
    store.save(journal("b", "2026-12-06T10:00:00.000Z"));
    expect(store.list().map((entry) => entry.id)).toEqual(["b", "a"]);
    expect(store.get("a")?.title).toBe("Run");
    expect(store.get("nope")).toBeNull();
    expect(store.get("../escape")).toBeNull();
    expect(store.delete("a")).toBe(true);
    expect(store.list()).toHaveLength(1);
  });
});

describe("createRunJournalRecorder", () => {
  const writeEvents = (eventsDir: string, threadId: string, events: RuntimeEvent[]): void => {
    mkdirSync(join(eventsDir), { recursive: true });
    writeFileSync(join(eventsDir, `${threadId}.ndjson`), events.map((item) => JSON.stringify(item)).join("\n"));
  };

  it("records a routine run from its thread events and keeps the journal on a second call", () => {
    const base = mkdtempSync(join(tmpdir(), "journals-rec-"));
    const eventsDir = join(base, "events");
    writeEvents(eventsDir, "thread-1", toolEvents());
    const recorder = createRunJournalRecorder({ dataDir: base, eventsDir, now: () => Date.parse("2026-12-06T10:00:07.000Z") });
    const run = {
      id: "run-1", routineId: "r1", routineName: "Morning check", botId: "b1", threadId: "thread-1",
      target: "bot" as const, runOn: "sanremes" as const, scheduledFor: 0, status: "completed" as const,
      manual: false, startedAt: Date.parse("2026-12-06T10:00:00.000Z"), createdAt: Date.parse("2026-12-06T10:00:00.000Z"),
    };
    const journal = recorder.record(run as never, "turn-1");
    expect(journal?.id).toBe("run-run-1");
    expect(journal?.steps).toHaveLength(2);
    expect(journal?.usage?.costUsd).toBe(0.02);
    expect(journal?.outcome).toBe("completed");
    expect(recorder.record(run as never, "turn-1")?.recordedAt).toBe(journal?.recordedAt);
  });

  it("records a bare turn by its latest completed turn", () => {
    const base = mkdtempSync(join(tmpdir(), "journals-turn-"));
    const eventsDir = join(base, "events");
    writeEvents(eventsDir, "thread-1", toolEvents());
    const recorder = createRunJournalRecorder({ dataDir: base, eventsDir });
    const journal = recorder.recordTurn({ botId: "b1", threadId: "thread-1", title: "Chat turn" });
    expect(journal?.id).toBe("turn-turn-1");
    expect(journal?.source).toBe("turn");
    expect(journal?.steps).toHaveLength(2);
  });

  it("returns null when the thread left no events", () => {
    const base = mkdtempSync(join(tmpdir(), "journals-none-"));
    const recorder = createRunJournalRecorder({ dataDir: base, eventsDir: join(base, "events") });
    expect(recorder.recordTurn({ botId: "b1", threadId: "thread-9", title: "Nothing" })).toBeNull();
  });
});

describe("createJournalReplayStarter", () => {
  it("starts a plain turn in the run's thread with the recorded steps", async () => {
    const calls: Array<{ botId: string; text: string; opts?: { threadId?: string } }> = [];
    const starter = createJournalReplayStarter(async (botId, text, opts) => {
      calls.push({ botId, text, opts });
    });
    const journal = {
      id: "run-1", source: "routine" as const, botId: "b1", threadId: "thread-1", title: "Morning check",
      startedAt: "2026-12-06T10:00:00.000Z", outcome: "completed" as const,
      steps: [{ index: 0, at: "2026-12-06T10:00:01.000Z", tool: "Read", label: "Read a file", kind: "read" as const, outcome: "ran" as const }],
      recordedAt: "2026-12-06T10:00:06.000Z",
    };
    const result = await starter(journal);
    expect(result).toEqual({ started: true, threadId: "thread-1" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.botId).toBe("b1");
    expect(calls[0]?.opts?.threadId).toBe("thread-1");
    expect(calls[0]?.text).toContain("Replay this recorded run");
    expect(calls[0]?.opts).not.toHaveProperty("automationRunId");
  });

  it("reports a refusal instead of throwing", async () => {
    const starter = createJournalReplayStarter(() => { throw new Error("bot is paused"); });
    const journal = {
      id: "run-1", source: "routine" as const, botId: "b1", threadId: "thread-1", title: "Morning check",
      startedAt: "2026-12-06T10:00:00.000Z", outcome: "completed" as const, steps: [], recordedAt: "2026-12-06T10:00:06.000Z",
    };
    await expect(starter(journal)).resolves.toEqual({ started: false, reason: "bot is paused" });
  });
});

describe("replayStepsFromEvents", () => {
  it("finds the first turn to complete after the replay started", () => {
    const replayed = [
      event({ type: "turn.started", turnId: "turn-2", createdAt: "2026-12-06T11:00:00.000Z" }),
      event({ type: "item.started", itemType: "tool", turnId: "turn-2", itemId: "i1", title: "Read", createdAt: "2026-12-06T11:00:01.000Z" }),
      event({ type: "item.completed", itemType: "tool", turnId: "turn-2", itemId: "i1", ok: true, createdAt: "2026-12-06T11:00:02.000Z" }),
      event({ type: "turn.completed", turnId: "turn-2", ok: true, usage: { input: 10, output: 5 }, createdAt: "2026-12-06T11:00:03.000Z" }),
    ];
    const found = replayStepsFromEvents([...toolEvents(), ...replayed], "2026-12-06T10:30:00.000Z");
    expect(found?.status).toBe("done");
    expect(found?.steps).toHaveLength(1);
    expect(replayStepsFromEvents(toolEvents(), "2026-12-06T10:30:00.000Z")).toBeNull();
  });
});
