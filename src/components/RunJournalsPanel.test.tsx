// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  journal: null as Record<string, unknown> | null,
  calls: [] as Array<{ name: string; arg?: string }>,
}));
vi.mock("@/lib/run-journals", () => ({
  listRunJournals: async () => { fixture.calls.push({ name: "list" }); return fixture.rows; },
  getRunJournal: async (id: string) => { fixture.calls.push({ name: "get", arg: id }); if (!fixture.journal) throw new Error("missing"); return fixture.journal; },
  recordRunJournal: async (runId: string) => { fixture.calls.push({ name: "record", arg: runId }); return fixture.journal; },
  replayRunJournal: async (id: string) => { fixture.calls.push({ name: "replay", arg: id }); return { ...fixture.journal, replay: { threadId: "thread-1", startedAt: "2026-12-06T12:00:00.000Z", status: "running" } }; },
  deleteRunJournal: async () => { fixture.calls.push({ name: "delete" }); },
}));

import { RunJournalsPanel } from "./RunJournalsPanel";

afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); fixture.rows = []; fixture.journal = null; fixture.calls = []; });

function render() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  return { host, root };
}

const row = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "run-run-1",
  source: "routine",
  botId: "b1",
  botName: "Scout",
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
  steps: [
    { index: 0, at: "2026-12-06T10:00:01.000Z", tool: "Read", label: "Read a file", kind: "read", outcome: "ran", input: '{"path":"a.txt"}', output: "hello", durationMs: 1500 },
    { index: 1, at: "2026-12-06T10:00:03.000Z", tool: "Bash", label: "Ran a command", kind: "local", outcome: "failed", durationMs: 2000 },
  ],
  usage: { input: 100, output: 50, costUsd: 0.02 },
  recordedAt: "2026-12-06T10:00:07.000Z",
  ...overrides,
});

it("lists journals and opens one to step through it", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.rows = [row(), row({ id: "run-run-2", title: "Evening check", runId: "run-2", routineId: "r2", recorded: false, stepCount: 0 })];
  fixture.journal = journal();
  const { host, root } = render();
  await act(async () => root.render(createElement(RunJournalsPanel)));
  expect(host.textContent).toContain("Morning check");
  expect(host.textContent).toContain("Evening check");
  expect(host.textContent).toContain("Not recorded yet");
  const openButton = [...host.querySelectorAll("button")].find((button) => button.textContent === "Morning check")!;
  await act(async () => openButton.click());
  expect(host.textContent).toContain("Read a file");
  expect(host.textContent).toContain("Step 1 of 2");
  expect(host.textContent).toContain('{"path":"a.txt"}');
  const next = host.querySelector<HTMLElement>('button[aria-label="Next step"]')!;
  await act(async () => next.click());
  expect(host.textContent).toContain("Step 2 of 2");
  expect(host.textContent).toContain("Ran a command");
  await act(async () => root.unmount());
});

it("replays from the open journal", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.rows = [row()];
  fixture.journal = journal();
  const { host, root } = render();
  await act(async () => root.render(createElement(RunJournalsPanel)));
  const openButton = [...host.querySelectorAll("button")].find((button) => button.textContent === "Morning check")!;
  await act(async () => openButton.click());
  const replayButton = [...host.querySelectorAll("button")].find((button) => button.textContent === "Replay")!;
  await act(async () => replayButton.click());
  expect(fixture.calls.some((call) => call.name === "replay" && call.arg === "run-run-1")).toBe(true);
  expect(host.textContent).toContain("Replaying…");
  await act(async () => root.unmount());
});

it("shows the empty state when nothing is journaled", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.rows = [];
  const { host, root } = render();
  await act(async () => root.render(createElement(RunJournalsPanel)));
  expect(host.textContent).toContain("No runs journaled yet");
  await act(async () => root.unmount());
});
