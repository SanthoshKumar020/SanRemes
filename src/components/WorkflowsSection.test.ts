// @vitest-environment happy-dom
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Action, AppState, Bot } from "@/state/store";

let state: AppState;
let dispatched: Action[] = [];
const apiMock = vi.fn(async (..._args: unknown[]) => ({}));

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state, dispatch: (action: Action) => { dispatched.push(action); } }),
    openBot: vi.fn(),
    api: (...args: Parameters<typeof actual.api>) => apiMock(...args),
  };
});
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => true }));
vi.mock("@/lib/thread-preferences", () => ({ useShowThreads: () => false }));

const { WorkflowsSection } = await import("./WorkflowsSection");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bot: Bot = {
  id: "b1", threadId: "t1", name: "Ada", title: "", description: "",
  color: "blue", notifications: false, unread: false, busy: false, messages: [], section: "",
  modelSelection: { instanceId: "claude", model: "fake" },
} as unknown as Bot;

const workflow = {
  id: "w1",
  request: "open Notes",
  createdAt: 1000,
  lastUsedAt: 2000,
  steps: [
    { tool: "launch_app", label: "Notes" },
    { tool: "click", label: "\"Save\" in Notes" },
  ],
};

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  dispatched = [];
  apiMock.mockReset();
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

async function renderWith(workflows: unknown[]) {
  apiMock.mockImplementation(async (...args: unknown[]) => {
    const path = args[0] as string;
    if (typeof path === "string" && path.includes("/saved-steps")) return { workflows };
    return {};
  });
  state = { ...initialState, bots: [bot] };
  await act(async () => {
    root.render(createElement(WorkflowsSection));
  });
  await act(async () => {
    await Promise.resolve();
  });
}

describe("WorkflowsSection", () => {
  it("shows each saved workflow as its steps in order", async () => {
    await renderWith([workflow]);
    expect(host.textContent).toContain("open Notes");
    expect(host.textContent).toContain("Open app");
    expect(host.textContent).toContain("Notes");
    expect(host.textContent).toContain("Click");
    expect(host.textContent).toContain("\"Save\" in Notes");
    expect(host.textContent).toContain("2 steps");
    expect(host.querySelector("button")?.textContent).toContain("Run");
  });

  it("runs a workflow by sending its request to the bot", async () => {
    await renderWith([workflow]);
    const run = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Run"));
    expect(run).toBeDefined();
    await act(async () => {
      run!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(dispatched).toContainEqual(expect.objectContaining({ type: "send", botId: "b1", text: "open Notes" }));
  });

  it("shows one line and one action when nothing is saved yet", async () => {
    await renderWith([]);
    expect(host.textContent).toContain("No saved workflows yet");
    expect(host.textContent).toContain("A computer task a bot does twice saves itself here.");
    expect(host.textContent).toContain("First, ask a bot to do a computer task in chat.");
    expect(host.textContent).toContain("Open Ada");
  });

  it("opens the bot's chat from the empty state's action", async () => {
    await renderWith([]);
    const open = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Open Ada"));
    expect(open).toBeDefined();
    await act(async () => {
      open!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(dispatched).toContainEqual({ type: "toggleAppSettings", open: false });
  });

  it("forgets a workflow from the surface", async () => {
    await renderWith([workflow]);
    apiMock.mockImplementation(async () => ({}));
    const forget = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Forget"));
    expect(forget).toBeDefined();
    await act(async () => {
      forget!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(apiMock).toHaveBeenCalledWith("/api/bots/b1/saved-steps/w1", { method: "DELETE" });
  });
});
