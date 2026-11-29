// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Action, AppState, Bot } from "@/state/store";
import type { SystemRecord } from "@/lib/systems";

let state: AppState;
let dispatched: Action[] = [];
const attachThreadMock = vi.fn(async (..._args: unknown[]) => {});
const openBotMock = vi.fn();

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state, dispatch: (action: Action) => { dispatched.push(action); } }),
    openBot: (...args: Parameters<typeof actual.openBot>) => openBotMock(...args),
  };
});
vi.mock("@/lib/thread-preferences", () => ({ useShowThreads: () => true }));
vi.mock("@/lib/systems", () => ({
  attachThread: (...args: unknown[]) => attachThreadMock(...args),
  useSystems: () => ({
    systems: [{
      id: "system-x", name: "X", description: "", objective: "", instructions: "", contextSources: [],
      outputFormat: { kind: "text" }, allowedTools: [], builtin: true, version: 1, createdAt: 0, updatedAt: 0,
    } as SystemRecord],
    loading: false, error: false, botDefaults: {}, threadAttachments: {}, refresh: async () => ({}),
  }),
}));

const { useTrySystemLink } = await import("./use-try-system-link");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Harness() {
  useTrySystemLink();
  return createElement("p", null, "harness");
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  dispatched = [];
  attachThreadMock.mockClear();
  openBotMock.mockClear();
  const bot = {
    id: "bot-1", threadId: "thread-1", name: "Ada", title: "", description: "", hidden: false,
    messages: [], tasks: [], activity: undefined, yourAccess: "edit",
    modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
  } as unknown as Bot;
  state = { ...initialState, bots: [bot], selectedId: "bot-1" } as AppState;
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.history.replaceState(null, "", "/");
});

describe("useTrySystemLink", () => {
  it("attaches the linked System, opens the chat and clears the hash", async () => {
    window.history.replaceState(null, "", "/#try-system=system-x");
    await act(async () => { root.render(createElement(Harness)); });
    expect(attachThreadMock).toHaveBeenCalledWith("thread-1", "system-x");
    expect(openBotMock).toHaveBeenCalledOnce();
    expect(window.location.hash).toBe("");
  });

  it("ignores other hashes", async () => {
    window.history.replaceState(null, "", "/#try-system=system-missing");
    await act(async () => { root.render(createElement(Harness)); });
    expect(attachThreadMock).not.toHaveBeenCalled();
    expect(openBotMock).not.toHaveBeenCalled();
  });
});
