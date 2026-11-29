// @vitest-environment happy-dom
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Action, AppState, Bot } from "@/state/store";

let state: AppState;
let dispatched: Action[] = [];

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state, dispatch: (action: Action) => { dispatched.push(action); } }),
    openThread: vi.fn(),
  };
});
vi.mock("@/lib/thread-preferences", () => ({ useShowThreads: () => false }));
const connectedFixture = vi.hoisted(() => ({
  services: { gmail: { connected: true, accounts: [{ id: "a1", status: "active" }] } } as Record<string, unknown>,
}));
vi.mock("@/lib/connected-apps", () => ({
  preloadConnectedApps: async () => ({ services: connectedFixture.services, authoritative: true }),
}));
vi.mock("@/lib/app-catalog-cache", () => ({
  appCatalogMemory: () => ({ cards: [{ slug: "gmail", label: "Gmail" }] }),
  loadAppCatalog: async () => ({ cards: [{ slug: "gmail", label: "Gmail" }] }),
}));

const { YourDaySection } = await import("./YourDaySection");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const now = Date.now();
const todayNine = new Date(now);
todayNine.setHours(9, 0, 0, 0);

const bot: Bot = {
  id: "b1", threadId: "t1", name: "Ada", title: "", description: "",
  color: "blue", notifications: false, unread: false, busy: false, messages: [], section: "",
  modelSelection: { instanceId: "claude", model: "fake" },
} as unknown as Bot;

const routine = {
  id: "r1", name: "Morning brief", botId: "b1", enabled: true, prompt: "Brief me",
  target: "bot", runOn: "sanremes", schedule: { type: "daily", at: 540 }, durationMinutes: 30,
  nextRunAt: todayNine.getTime(), createdAt: 1, updatedAt: 1,
};

const run = {
  id: "run-1", routineId: "r1", routineName: "Morning brief", target: "bot", runOn: "sanremes",
  botId: "b1", scheduledFor: now - 3600_000, startedAt: now - 3600_000, finishedAt: now - 3000_000,
  status: "completed", manual: false, output: "The brief is ready.", resultsThreadId: "t1",
};

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  dispatched = [];
  connectedFixture.services = { gmail: { connected: true, accounts: [{ id: "a1", status: "active" }] } };
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

async function renderSection(over: Partial<AppState> = {}) {
  state = {
    ...initialState,
    bots: [bot],
    routines: [routine as never],
    routineRuns: [run as never],
    routinesLoadState: "ready",
    ...over,
  };
  await act(async () => {
    root.render(createElement(YourDaySection));
  });
  await act(async () => {
    await Promise.resolve();
  });
}

describe("YourDaySection", () => {
  it("shows today's routines, runs and connected apps in one place", async () => {
    await renderSection();
    expect(host.textContent).toContain("Your day");
    expect(host.textContent).toContain("Morning brief");
    expect(host.textContent).toContain("Completed");
    expect(host.textContent).toContain("Gmail");
    expect(host.textContent).toContain("Open routines");
  });

  it("opens a routine from its row", async () => {
    await renderSection();
    const row = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Morning brief"));
    expect(row).toBeDefined();
    await act(async () => {
      row!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(dispatched).toContainEqual(expect.objectContaining({ type: "showRoutines", routineId: "r1" }));
  });

  it("shows one line and one action when nothing is scheduled", async () => {
    connectedFixture.services = {};
    await renderSection({
      routines: [], routineRuns: [],
    });
    expect(host.textContent).toContain("Nothing scheduled today");
  });
});
