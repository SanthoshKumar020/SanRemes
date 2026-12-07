// @vitest-environment happy-dom
import { act, createElement } from "react";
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
  };
});

const { UsageInsights } = await import("./UsageInsights");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const makeBot = (id: string, name: string, tasks: Bot["tasks"] = []): Bot => ({
  id, threadId: `thread-${id}`, name, title: "", description: "", hidden: false,
  messages: [], tasks, activity: undefined, yourAccess: "edit",
  modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
}) as unknown as Bot;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  dispatched = [];
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("UsageInsights", () => {
  it("totals tracked usage per bot and per day, with costs only where reported", async () => {
    const now = Date.now();
    state = {
      ...initialState,
      bots: [
        makeBot("bot-a", "Ada", [
          { threadId: "t1", title: "One", createdAt: now, usage: { input: 1000, output: 500, costUsd: 0.02, turns: 2 } },
          { threadId: "t2", title: "Two", createdAt: now, usage: { input: 2000, output: 0, costUsd: null, turns: 1 } },
        ]),
      ],
    } as AppState;
    await act(async () => { root.render(createElement(UsageInsights)); });
    expect(text()).toContain("Ada");
    expect(text()).toContain("3.5k");
    expect(text()).toContain("$0.02");
    expect(text()).toContain("3 turns");
    expect(text()).toContain("Latest run");
    expect(text()).toContain("2k");
  });

  it("shows the tokens context compression saved, when any were saved", async () => {
    state = {
      ...initialState,
      bots: [
        makeBot("bot-a", "Ada", [
          { threadId: "t1", title: "One", createdAt: Date.now(), usage: { input: 10000, output: 0, costUsd: null, turns: 1, tokensSaved: 1500 } },
        ]),
      ],
    } as AppState;
    await act(async () => { root.render(createElement(UsageInsights)); });
    expect(text()).toContain("Context compression saved 1.5k");
  });

  it("says plainly when no run reported a cost, and links to full usage", async () => {
    state = {
      ...initialState,
      bots: [
        makeBot("bot-a", "Ada", [
          { threadId: "t1", title: "One", createdAt: Date.now(), usage: { input: 100, output: 50, costUsd: null, turns: 1 } },
        ]),
      ],
    } as AppState;
    await act(async () => { root.render(createElement(UsageInsights)); });
    expect(text()).toContain("No run reported a cost");
    expect(text()).not.toContain("Context compression saved");
    const details = [...host.querySelectorAll("button")].find((one) => one.textContent?.includes("Full usage in Settings")) ?? null;
    expect(details).not.toBeNull();
    await act(async () => { details!.click(); });
    expect(dispatched).toContainEqual({ type: "toggleAppSettings", open: true, section: "data" });
  });

  it("has an empty state with no usage", async () => {
    state = { ...initialState, bots: [makeBot("bot-a", "Ada", [])] } as AppState;
    await act(async () => { root.render(createElement(UsageInsights)); });
    expect(text()).toContain("No usage yet");
    expect(text()).not.toContain("Latest run");
  });
});
