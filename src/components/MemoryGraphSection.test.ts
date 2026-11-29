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
vi.mock("@/lib/thread-preferences", () => ({ useShowThreads: () => false }));

const { MemoryGraphSection } = await import("./MemoryGraphSection");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ada: Bot = {
  id: "b1", threadId: "t1", name: "Ada", title: "", description: "",
  color: "blue", notifications: false, unread: false, busy: false, messages: [], section: "Crew",
  modelSelection: { instanceId: "claude", model: "fake" },
} as unknown as Bot;
const bo: Bot = {
  ...ada, id: "b2", threadId: "t2", name: "Bo",
} as unknown as Bot;

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  dispatched = [];
  apiMock.mockReset();
  apiMock.mockImplementation(async (...args: unknown[]) => {
    const path = args[0] as string;
    if (typeof path === "string" && path.includes("/api/section-context")) return { label: "Crew", text: "Crew notes: ship on Friday." };
    if (typeof path === "string" && path.includes("/api/team-memory")) {
      return { entries: [{ id: "e1", name: "Acme", detail: "A client", source: { botId: "b1", botName: "Ada" } }] };
    }
    return {};
  });
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

describe("MemoryGraphSection", () => {
  it("maps bots to the shared memory they share and saved", async () => {
    state = { ...initialState, bots: [ada, bo], sections: ["Crew"], groups: [] };
    await act(async () => {
      root.render(createElement(MemoryGraphSection));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(host.textContent).toContain("Ada");
    expect(host.textContent).toContain("Bo");
    expect(host.textContent).toContain("Shared notes for Crew");
    expect(host.textContent).toContain("Crew notes: ship on Friday.");
    expect(host.textContent).toContain("Acme");
    expect(host.textContent).toContain("Saved by Ada");
  });

  it("says so when there is no shared memory", async () => {
    apiMock.mockImplementation(async (...args: unknown[]) => {
      const path = args[0] as string;
      if (typeof path === "string" && path.includes("/api/section-context")) return { label: "Crew", text: "" };
      if (typeof path === "string" && path.includes("/api/team-memory")) return { entries: [] };
      return {};
    });
    state = { ...initialState, bots: [ada], sections: ["Crew"], groups: [] };
    await act(async () => {
      root.render(createElement(MemoryGraphSection));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(host.textContent).toContain("No shared memory yet");
    expect(host.textContent).toContain("Bots save shared notes from their chats.");
    expect(host.textContent).toContain("First, ask a bot in chat to remember something for the team.");
    expect(host.textContent).toContain("Open Ada");
  });
});
