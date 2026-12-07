// @vitest-environment happy-dom
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { AppState, Bot } from "@/state/store";

const fixture = vi.hoisted(() => ({
  api: vi.fn(),
  state: {} as AppState,
  onLanded: vi.fn(),
}));
vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    api: (...args: unknown[]) => fixture.api(...args),
    useStore: () => ({ state: fixture.state, dispatch: vi.fn() }),
  };
});

const { SearchResults } = await import("./SearchResults");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.now();
const hits = [
  { botId: "bot-1", name: "Ada", threadId: "t1", messageId: "m1", role: "user", kind: "text", at: NOW, snippet: "hello world", matchStart: 0, matchLength: 5, onActivePath: true },
  { botId: "bot-1", name: "Ada", threadId: "t1", messageId: "m2", role: "bot", kind: "text", at: NOW, snippet: "hello back", matchStart: 0, matchLength: 5, onActivePath: true },
  { botId: "bot-2", name: "Bo", threadId: "t2", messageId: "m3", role: "bot", kind: "activity", at: NOW, snippet: "hello ran a step", matchStart: 0, matchLength: 5, onActivePath: true },
];
const bot = (over: Partial<Bot> & { id: string }): Bot => ({
  name: "Ada", threadId: "t1", messages: [], tasks: [], hidden: false, ...over,
} as unknown as Bot);

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const button = (label: string) => [...host.querySelectorAll("button")].find((node) => node.textContent?.trim() === label) ?? null;
const select = (label: string) => host.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement | null;
const setSelect = (label: string, value: string) => {
  const node = select(label);
  if (!node) throw new Error(`missing select ${label}`);
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value")!.set!;
  flushSync(() => { setter.call(node, value); node.dispatchEvent(new Event("change", { bubbles: true })); });
};
const settle = async () => {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); });
};

beforeEach(() => {
  setLocale("en");
  fixture.api.mockReset();
  fixture.onLanded.mockReset();
  fixture.api.mockImplementation(async (path: string) => {
    // Mirrors the server: filters narrow the whole history before the limit.
    const params = new URL(path, "http://x").searchParams;
    const threadId = params.get("threadId");
    const chatId = params.get("chatId");
    const since = Number(params.get("since") ?? 0);
    const role = params.get("role");
    const kind = params.get("kind");
    return { hits: hits.filter((hit) =>
      (!threadId || hit.threadId === threadId)
      && (!chatId || hit.botId === chatId || (hit as { groupId?: string }).groupId === chatId)
      && (!since || hit.at >= since)
      && (!role || hit.role === role)
      && (!kind || hit.kind === kind)) };
  });
  fixture.state = {
    ...initialState,
    bots: [bot({ id: "bot-1", name: "Ada", threadId: "t1" }), bot({ id: "bot-2", name: "Bo", threadId: "t2" })],
    groups: [],
    selectedId: "bot-1",
  } as unknown as AppState;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

function render() {
  flushSync(() => root.render(createElement(SearchResults, { query: "hello", onLanded: fixture.onLanded })));
}

describe("SearchResults filters", () => {
  it("shows every chat by default, with the scope toggle and filters", async () => {
    render();
    await settle();
    expect(text()).toContain("hello world");
    expect(text()).toContain("hello back");
    expect(text()).toContain("hello ran a step");
    expect(button("This chat")).not.toBeNull();
    expect(button("All chats")).not.toBeNull();
    expect(select("Bot")).not.toBeNull();
    expect(select("Date")).not.toBeNull();
    expect(select("Type")).not.toBeNull();
  });

  it("narrows to this chat on the server, with the query intact", async () => {
    render();
    await settle();
    flushSync(() => button("This chat")!.click());
    await settle();
    expect(fixture.api).toHaveBeenLastCalledWith(expect.stringContaining("threadId=t1"));
    expect(text()).toContain("hello world");
    expect(text()).toContain("hello back");
    expect(text()).not.toContain("hello ran a step");
  });

  it("narrows to one chat, to your messages, or to activity on the server", async () => {
    render();
    await settle();
    setSelect("Bot", "bot-2");
    await settle();
    expect(fixture.api).toHaveBeenLastCalledWith(expect.stringContaining("chatId=bot-2"));
    expect(text()).not.toContain("hello world");
    expect(text()).toContain("hello ran a step");
    setSelect("Bot", "");
    setSelect("Type", "yours");
    await settle();
    expect(fixture.api).toHaveBeenLastCalledWith(expect.stringContaining("role=user"));
    expect(text()).toContain("hello world");
    expect(text()).not.toContain("hello back");
    expect(text()).not.toContain("hello ran a step");
    setSelect("Type", "activity");
    await settle();
    expect(fixture.api).toHaveBeenLastCalledWith(expect.stringContaining("kind=activity"));
    expect(text()).toContain("hello ran a step");
    expect(text()).not.toContain("hello world");
  }, 60_000);

  it("keeps the search when the fetch fails", async () => {
    fixture.api.mockRejectedValue(new Error("down"));
    render();
    await settle();
    expect(text()).toContain("couldn't search: down");
    expect(button("This chat")).not.toBeNull();
    expect(text()).not.toContain("hello world");
  }, 60_000);
});
