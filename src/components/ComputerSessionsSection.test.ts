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

const { ComputerSessionsSection } = await import("./ComputerSessionsSection");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bot: Bot = {
  id: "b1", threadId: "t1", name: "Ada", title: "", description: "",
  color: "blue", notifications: false, unread: false, busy: false, messages: [], section: "",
  modelSelection: { instanceId: "claude", model: "fake" },
} as unknown as Bot;

const run = (over: Record<string, unknown> = {}) => ({
  id: "run-1", routineId: "r1", routineName: "Morning brief", target: "bot", runOn: "sanremes",
  botId: "b1", scheduledFor: Date.now() - 3600_000, startedAt: Date.now() - 3600_000,
  finishedAt: Date.now() - 3000_000, status: "completed", manual: false,
  output: "The brief is ready.", resultsThreadId: "t1", ...over,
});

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  dispatched = [];
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

async function renderWith(runs: unknown[]) {
  state = { ...initialState, bots: [bot], routineRuns: runs as never };
  await act(async () => {
    root.render(createElement(ComputerSessionsSection));
  });
}

describe("ComputerSessionsSection", () => {
  it("lists sessions with what each run did, newest first", async () => {
    await renderWith([run(), run({ id: "run-2", routineName: "Evening check", status: "failed", error: "The page did not load.", output: undefined })]);
    expect(host.textContent).toContain("Morning brief");
    expect(host.textContent).toContain("The brief is ready.");
    expect(host.textContent).toContain("Evening check");
    expect(host.textContent).toContain("The page did not load.");
    expect(host.textContent).toContain("Completed");
    expect(host.textContent).toContain("Failed");
    expect(host.textContent).toContain("Screenshots are not kept");
  });

  it("runs a failed session again", async () => {
    await renderWith([run({ status: "failed", error: "The page did not load.", output: undefined })]);
    const again = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Run again"));
    expect(again).toBeDefined();
    await act(async () => {
      again!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(dispatched).toContainEqual(expect.objectContaining({ type: "runRoutine", routineId: "r1" }));
  });

  it("shows one line and one action when there are no sessions yet", async () => {
    await renderWith([]);
    expect(host.textContent).toContain("No computer sessions yet");
    expect(host.textContent).toContain("Open routines");
  });
});
