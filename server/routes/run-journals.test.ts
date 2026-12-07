import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import type { RequestAuth } from "../request-auth.ts";
import { createRunJournalRoutes } from "./run-journals.ts";
import { PASS, type RouteContext } from "./table.ts";

const auth = { kind: "loopback", scopes: ["admin"] } as unknown as RequestAuth;

interface CallOptions {
  dataDir: string;
  eventsDir: string;
  runs?: Array<Record<string, unknown>>;
  replay?: (journal: unknown) => Promise<{ started: boolean; threadId?: string; reason?: string }>;
  body?: unknown;
}

function callRoute(method: string, path: string, options: CallOptions) {
  const route = createRunJournalRoutes({
    visible: () => ({ bot: (botId) => botId !== "hidden-bot", thread: (threadId) => threadId !== "t-hidden" }),
    routines: () => ({
      listRuns: () => (options.runs ?? []) as never,
    }) as never,
    replay: (options.replay ?? (async () => ({ started: true, threadId: "thread-1" }))) as never,
    dataDir: options.dataDir,
    eventsDir: options.eventsDir,
    now: () => Date.parse("2026-12-06T12:00:00.000Z"),
  });
  const sent: { status?: number; body?: unknown } = {};
  return route({
    req: {} as never, res: {} as never, url: new URL(path, "http://127.0.0.1"), path, method,
    auth, readBody: (async () => options.body ?? null) as RouteContext["readBody"],
    json: ((_res: never, status: number, value: unknown) => { sent.status = status; sent.body = value; }) as RouteContext["json"],
  }).then((out) => ({ out, sent }));
}

const journalFile = (dataDir: string, journal: Record<string, unknown>): void => {
  mkdirSync(join(dataDir, "run-journals"), { recursive: true });
  writeFileSync(join(dataDir, "run-journals", `${journal.id}.json`), JSON.stringify(journal));
};

const storedJournal = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "run-run-1",
  source: "routine",
  botId: "b1",
  botName: "Scout",
  threadId: "thread-1",
  title: "Morning check",
  runId: "run-1",
  routineId: "r1",
  startedAt: "2026-12-06T10:00:00.000Z",
  endedAt: "2026-12-06T10:00:06.000Z",
  outcome: "completed",
  steps: [{ index: 0, at: "2026-12-06T10:00:01.000Z", tool: "Read", label: "Read a file", kind: "read", outcome: "ran" }],
  recordedAt: "2026-12-06T10:00:07.000Z",
  ...overrides,
});

const runRow = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "run-2", routineId: "r2", routineName: "Evening check", botId: "b1", threadId: "thread-2",
  target: "bot", runOn: "sanremes", scheduledFor: 0, status: "completed", manual: false,
  startedAt: Date.parse("2026-12-06T11:00:00.000Z"), finishedAt: Date.parse("2026-12-06T11:00:05.000Z"),
  createdAt: Date.parse("2026-12-06T11:00:00.000Z"),
  ...overrides,
});

describe("GET /api/run-journals", () => {
  it("lists stored journals and unrecorded ended runs, hiding what the caller may not see", async () => {
    const base = mkdtempSync(join(tmpdir(), "rj-list-"));
    journalFile(base, storedJournal());
    const { sent } = await callRoute("GET", "/api/run-journals", {
      dataDir: base, eventsDir: join(base, "events"),
      runs: [runRow(), runRow({ id: "run-3", botId: "hidden-bot", threadId: "t-hidden" }), runRow({ id: "run-4", status: "running" })],
    });
    expect(sent.status).toBe(200);
    const body = sent.body as { journals: Array<{ id: string; recorded: boolean }> };
    expect(body.journals.map((row) => row.id)).toEqual(["run-run-2", "run-run-1"]);
    expect(body.journals[0]?.recorded).toBe(false);
    expect(body.journals[1]?.recorded).toBe(true);
  });

  it("does not list a run twice once it is journaled", async () => {
    const base = mkdtempSync(join(tmpdir(), "rj-list2-"));
    journalFile(base, storedJournal());
    const { sent } = await callRoute("GET", "/api/run-journals", {
      dataDir: base, eventsDir: join(base, "events"),
      runs: [runRow({ id: "run-1", routineName: "Morning check", threadId: "thread-1" })],
    });
    const body = sent.body as { journals: Array<{ id: string }> };
    expect(body.journals.map((row) => row.id)).toEqual(["run-run-1"]);
  });
});

describe("GET /api/run-journals/:id", () => {
  it("returns the journal and 404s for hidden or missing journals", async () => {
    const base = mkdtempSync(join(tmpdir(), "rj-get-"));
    journalFile(base, storedJournal());
    journalFile(base, storedJournal({ id: "run-run-9", botId: "hidden-bot", threadId: "t-hidden" }));
    const found = await callRoute("GET", "/api/run-journals/run-run-1", { dataDir: base, eventsDir: join(base, "events") });
    expect(found.sent.status).toBe(200);
    const hidden = await callRoute("GET", "/api/run-journals/run-run-9", { dataDir: base, eventsDir: join(base, "events") });
    expect(hidden.sent.status).toBe(404);
    const missing = await callRoute("GET", "/api/run-journals/nope", { dataDir: base, eventsDir: join(base, "events") });
    expect(missing.sent.status).toBe(404);
  });

  it("computes the replay diff live once the replay turn completes", async () => {
    const base = mkdtempSync(join(tmpdir(), "rj-diff-"));
    const eventsDir = join(base, "events");
    mkdirSync(eventsDir, { recursive: true });
    const events = [
      { eventId: "e1", provider: "test", threadId: "thread-1", createdAt: "2026-12-06T11:00:00.000Z", type: "turn.started", turnId: "turn-2" },
      { eventId: "e2", provider: "test", threadId: "thread-1", createdAt: "2026-12-06T11:00:01.000Z", type: "item.started", itemType: "tool", turnId: "turn-2", itemId: "i1", title: "Read" },
      { eventId: "e3", provider: "test", threadId: "thread-1", createdAt: "2026-12-06T11:00:02.000Z", type: "item.completed", itemType: "tool", turnId: "turn-2", itemId: "i1", ok: true },
      { eventId: "e4", provider: "test", threadId: "thread-1", createdAt: "2026-12-06T11:00:03.000Z", type: "turn.completed", turnId: "turn-2", ok: true, usage: { input: 5, output: 2 } },
    ];
    writeFileSync(join(eventsDir, "thread-1.ndjson"), events.map((item) => JSON.stringify(item)).join("\n"));
    journalFile(base, storedJournal({ replay: { threadId: "thread-1", startedAt: "2026-12-06T10:30:00.000Z", status: "running" } }));
    const { sent } = await callRoute("GET", "/api/run-journals/run-run-1", { dataDir: base, eventsDir });
    expect(sent.status).toBe(200);
    const body = sent.body as { journal: { replay?: { status: string; diff?: { matched: number; stepsCompared: number } } } };
    expect(body.journal.replay?.status).toBe("done");
    expect(body.journal.replay?.diff).toEqual(expect.objectContaining({ matched: 1, stepsCompared: 1 }));
  });
});

describe("POST /api/run-journals/record", () => {
  it("records a run from its thread events", async () => {
    const base = mkdtempSync(join(tmpdir(), "rj-record-"));
    const eventsDir = join(base, "events");
    mkdirSync(eventsDir, { recursive: true });
    const events = [
      { eventId: "e1", provider: "test", threadId: "thread-2", createdAt: "2026-12-06T11:00:00.000Z", type: "turn.started", turnId: "turn-9" },
      { eventId: "e2", provider: "test", threadId: "thread-2", createdAt: "2026-12-06T11:00:01.000Z", type: "item.started", itemType: "tool", turnId: "turn-9", itemId: "i1", title: "Read" },
      { eventId: "e3", provider: "test", threadId: "thread-2", createdAt: "2026-12-06T11:00:02.000Z", type: "item.completed", itemType: "tool", turnId: "turn-9", itemId: "i1", ok: true },
      { eventId: "e4", provider: "test", threadId: "thread-2", createdAt: "2026-12-06T11:00:03.000Z", type: "turn.completed", turnId: "turn-9", ok: true, usage: { input: 5, output: 2 } },
    ];
    writeFileSync(join(eventsDir, "thread-2.ndjson"), events.map((item) => JSON.stringify(item)).join("\n"));
    const { sent } = await callRoute("POST", "/api/run-journals/record", {
      dataDir: base, eventsDir, runs: [runRow()], body: { runId: "run-2" },
    });
    expect(sent.status).toBe(201);
    const body = sent.body as { journal: { id: string; steps: unknown[] } };
    expect(body.journal.id).toBe("run-run-2");
    expect(body.journal.steps).toHaveLength(1);
  });

  it("404s when the run left no recorded steps", async () => {
    const base = mkdtempSync(join(tmpdir(), "rj-record-none-"));
    const { sent } = await callRoute("POST", "/api/run-journals/record", {
      dataDir: base, eventsDir: join(base, "events"), runs: [runRow()], body: { runId: "run-2" },
    });
    expect(sent.status).toBe(404);
  });
});

describe("POST /api/run-journals/:id/replay", () => {
  it("starts a replay and stores it as running", async () => {
    const base = mkdtempSync(join(tmpdir(), "rj-replay-"));
    journalFile(base, storedJournal());
    const started: unknown[] = [];
    const { sent } = await callRoute("POST", "/api/run-journals/run-run-1/replay", {
      dataDir: base, eventsDir: join(base, "events"),
      replay: (async (journal: unknown) => { started.push(journal); return { started: true, threadId: "thread-1" }; }) as never,
    });
    expect(sent.status).toBe(200);
    expect(started).toHaveLength(1);
    const body = sent.body as { journal: { replay?: { status: string } } };
    expect(body.journal.replay?.status).toBe("running");
  });

  it("refuses a second replay while one is running and surfaces a refusal", async () => {
    const base = mkdtempSync(join(tmpdir(), "rj-replay2-"));
    journalFile(base, storedJournal({ replay: { threadId: "thread-1", startedAt: "2026-12-06T11:30:00.000Z", status: "running" } }));
    const busy = await callRoute("POST", "/api/run-journals/run-run-1/replay", { dataDir: base, eventsDir: join(base, "events") });
    expect(busy.sent.status).toBe(409);
    const base2 = mkdtempSync(join(tmpdir(), "rj-replay3-"));
    journalFile(base2, storedJournal());
    const refused = await callRoute("POST", "/api/run-journals/run-run-1/replay", {
      dataDir: base2, eventsDir: join(base2, "events"),
      replay: (async () => ({ started: false, reason: "bot is paused" })) as never,
    });
    expect(refused.sent.status).toBe(409);
    expect((refused.sent.body as { error: string }).error).toBe("bot is paused");
  });
});

describe("DELETE /api/run-journals/:id", () => {
  it("deletes a visible journal and 404s for a hidden one", async () => {
    const base = mkdtempSync(join(tmpdir(), "rj-del-"));
    journalFile(base, storedJournal());
    const deleted = await callRoute("DELETE", "/api/run-journals/run-run-1", { dataDir: base, eventsDir: join(base, "events") });
    expect(deleted.sent.status).toBe(200);
    const again = await callRoute("DELETE", "/api/run-journals/run-run-1", { dataDir: base, eventsDir: join(base, "events") });
    expect(again.sent.status).toBe(404);
  });
});

describe("other paths", () => {
  it("passes on", async () => {
    const base = mkdtempSync(join(tmpdir(), "rj-pass-"));
    const { out } = await callRoute("GET", "/api/other", { dataDir: base, eventsDir: join(base, "events") });
    expect(out).toBe(PASS);
  });
});
