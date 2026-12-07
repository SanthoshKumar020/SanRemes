// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Action, AppState, Bot } from "@/state/store";

let state: AppState;
let dispatched: Action[] = [];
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

const { BotComparison } = await import("./BotComparison");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const makeBot = (id: string, name: string, messages: Bot["messages"] = []): Bot => ({
  id, threadId: `thread-${id}`, name, title: "", description: "", hidden: false,
  messages, tasks: [], activity: undefined, yourAccess: "edit",
  modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
}) as unknown as Bot;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const choose = async (index: number, value: string) => {
  const field = host.querySelectorAll("select")[index]!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("change", { bubbles: true }));
  });
};
const typeTask = async (value: string) => {
  const field = host.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const click = async (label: string) => {
  const el = [...host.querySelectorAll("button")].find((one) => one.textContent?.trim().includes(label)) ?? null;
  if (!el) throw new Error(`missing button ${label}`);
  await act(async () => { el.click(); });
};

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  dispatched = [];
  openBotMock.mockClear();
  const replyAt = Date.now() + 60_000;
  state = {
    ...initialState,
    bots: [
      makeBot("bot-a", "Ada", [{ id: "m1", role: "bot", kind: "text", text: "Ada says tidy.", at: replyAt } as Bot["messages"][number]]),
      makeBot("bot-b", "Bo", [{ id: "m2", role: "bot", kind: "text", text: "Bo says tidy.", at: replyAt } as Bot["messages"][number]]),
    ],
  } as AppState;
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("BotComparison", () => {
  it("sends the same task to both bots and shows both replies side by side", async () => {
    await act(async () => { root.render(createElement(BotComparison)); });
    await choose(0, "bot-a");
    await choose(1, "bot-b");
    await typeTask("Summarise this in one line.");
    await click("Send to both");
    const sends = dispatched.filter((action) => action.type === "send");
    expect(sends).toHaveLength(2);
    expect(sends.map((action) => (action as { botId: string }).botId).sort()).toEqual(["bot-a", "bot-b"]);
    expect(sends.every((action) => (action as { text: string }).text === "Summarise this in one line.")).toBe(true);
    expect(text()).toContain("Ada says tidy.");
    expect(text()).toContain("Bo says tidy.");
    expect(text()).not.toContain("Waiting for a reply");
  });

  it("refuses the same bot twice", async () => {
    await act(async () => { root.render(createElement(BotComparison)); });
    await choose(0, "bot-a");
    await choose(1, "bot-a");
    await typeTask("Hello.");
    await click("Send to both");
    expect(dispatched.filter((action) => action.type === "send")).toHaveLength(0);
    expect(text()).toContain("Pick two different bots.");
  });
});
