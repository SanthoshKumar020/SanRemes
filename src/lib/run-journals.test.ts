// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("../state/api", () => ({ api: fixture.api }));

import { deleteRunJournal, getRunJournal, listRunJournals, recordRunJournal, replayRunJournal } from "./run-journals";

const summary = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "run-run-1",
  source: "routine",
  botId: "b1",
  threadId: "thread-1",
  title: "Morning check",
  runId: "run-1",
  routineId: "r1",
  startedAt: "2026-12-06T10:00:00.000Z",
  outcome: "completed",
  stepCount: 2,
  recordedAt: "2026-12-06T10:00:07.000Z",
  recorded: true,
  ...overrides,
});

const journal = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  ...summary(),
  steps: [{ index: 0, at: "2026-12-06T10:00:01.000Z", tool: "Read", label: "Read a file", kind: "read", outcome: "ran" }],
  ...overrides,
});

describe("listRunJournals", () => {
  it("returns stored and unrecorded rows", async () => {
    fixture.api.mockResolvedValueOnce({ journals: [summary(), { ...summary({ id: "run-run-2", runId: "run-2", routineId: "r2", stepCount: 0, recorded: false }) }] });
    const rows = await listRunJournals();
    expect(rows).toHaveLength(2);
    expect(rows[0]?.recorded).toBe(true);
    expect(rows[1]?.recorded).toBe(false);
    expect(fixture.api).toHaveBeenCalledWith("/api/run-journals");
  });

  it("throws when a row is out of shape", async () => {
    fixture.api.mockResolvedValueOnce({ journals: [{ id: "x" }] });
    await expect(listRunJournals()).rejects.toThrow("does not understand");
  });
});

describe("getRunJournal", () => {
  it("returns the parsed journal", async () => {
    fixture.api.mockResolvedValueOnce({ journal: journal() });
    const found = await getRunJournal("run-run-1");
    expect(found.steps).toHaveLength(1);
    expect(fixture.api).toHaveBeenCalledWith("/api/run-journals/run-run-1");
  });
});

describe("recordRunJournal", () => {
  it("posts the run id and returns the journal", async () => {
    fixture.api.mockResolvedValueOnce({ journal: journal() });
    const recorded = await recordRunJournal("run-1");
    expect(recorded.id).toBe("run-run-1");
    expect(fixture.api).toHaveBeenCalledWith("/api/run-journals/record", { method: "POST", body: JSON.stringify({ runId: "run-1" }) });
  });
});

describe("replayRunJournal", () => {
  it("posts a replay and returns the journal with its replay", async () => {
    fixture.api.mockResolvedValueOnce({ journal: journal({ replay: { threadId: "thread-1", startedAt: "2026-12-06T12:00:00.000Z", status: "running" } }) });
    const replayed = await replayRunJournal("run-run-1");
    expect(replayed.replay?.status).toBe("running");
    expect(fixture.api).toHaveBeenCalledWith("/api/run-journals/run-run-1/replay", { method: "POST" });
  });
});

describe("deleteRunJournal", () => {
  it("deletes by id", async () => {
    fixture.api.mockResolvedValueOnce({});
    await deleteRunJournal("run-run-1");
    expect(fixture.api).toHaveBeenCalledWith("/api/run-journals/run-run-1", { method: "DELETE" });
  });
});
