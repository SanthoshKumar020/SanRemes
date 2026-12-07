// @vitest-environment happy-dom
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { Action, AppState } from "@/state/store";
import type { FeedItem } from "@/lib/activity-feed";

let state: AppState;
let dispatched: Action[] = [];
const openBotMock = vi.fn();
const openThreadMock = vi.fn();
const openInboxMock = vi.fn();
const refreshNeedsYouMock = vi.fn();
const apiMock = vi.fn(async (..._args: unknown[]) => ({ groups: [] }));

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state, dispatch: (action: Action) => { dispatched.push(action); } }),
    openBot: (...args: Parameters<typeof actual.openBot>) => openBotMock(...args),
    openThread: (...args: Parameters<typeof actual.openThread>) => openThreadMock(...args),
    api: (...args: Parameters<typeof actual.api>) => apiMock(...args),
  };
});
vi.mock("@/state/inbox", async (original) => {
  const actual = await original<typeof import("@/state/inbox")>();
  return { ...actual, openInbox: (...args: Parameters<typeof actual.openInbox>) => openInboxMock(...args) };
});
vi.mock("@/state/team-people", () => ({ refreshNeedsYou: (...args: unknown[]) => refreshNeedsYouMock(...args) }));
vi.mock("@/lib/thread-preferences", () => ({ useShowThreads: () => true }));

const { ActivityFeed } = await import("./ActivityFeed");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.now();
const item = (over: Partial<FeedItem> = {}): FeedItem => ({
  id: `item-${Math.random()}`,
  kind: "done",
  at: NOW - 1000,
  title: "Draft is ready",
  detail: "Ada",
  botName: "Ada",
  target: { type: "chat", botId: "bot-1", threadId: "thread-1", messageId: "m1" },
  ...over,
});

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((one) => one.textContent?.includes(label)) ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};

function render(items: FeedItem[], adminError: string | null = null) {
  act(() => {
    root.render(createElement(ActivityFeed, { items, adminError, onRefreshAdmin: () => {} }));
  });
}

beforeEach(() => {
  setLocale("en");
  dispatched = [];
  openBotMock.mockClear();
  openThreadMock.mockClear();
  openInboxMock.mockClear();
  refreshNeedsYouMock.mockClear();
  apiMock.mockClear();
  apiMock.mockImplementation(async (..._args: unknown[]) => ({ groups: [] }));
  state = {
    ...initialState,
    connected: true,
    hydrated: true,
    bots: [{
      id: "bot-1", threadId: "thread-1", name: "Ada", hidden: false, messages: [], tasks: [],
    } as unknown as AppState["bots"][number]],
    groups: [],
  };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

describe("ActivityFeed", () => {
  it("reviews the day in plain words and opens the lines behind a number", () => {
    render([
      item({ id: "d1" }),
      item({ id: "n1", kind: "needs", title: "Ada is asking", at: NOW - 500, target: { type: "chat", botId: "bot-1", threadId: "thread-1" } }),
    ]);
    expect(text()).toContain("1 tasks finished");
    expect(text()).toContain("1 things need you");
    click(button("1 things need you"));
    expect(text()).toContain("Ada is asking");
    expect(text()).not.toContain("Draft is ready");
  });

  it("opens a finished line in its chat and a need in its inbox row", () => {
    render([
      item({ id: "d1" }),
      item({ id: "n1", kind: "needs", title: "Approval waiting", target: { type: "inbox", rowId: "row-1" } }),
    ]);
    click(button("Draft is ready"));
    expect(openBotMock).toHaveBeenCalled();
    expect(dispatched).toContainEqual({ type: "focusMessage", threadId: "thread-1", messageId: "m1" });
    click(button("Approval waiting"));
    expect(openInboxMock).toHaveBeenCalledWith({ reading: "row-1" });
  });

  it("marks a message need read when it is opened", async () => {
    render([
      item({ id: "n1", kind: "needs", title: "Ada is asking", target: { type: "chat", botId: "bot-1", threadId: "thread-1", markRead: true } }),
    ]);
    click(button("Ada is asking"));
    await act(async () => {});
    expect(apiMock).toHaveBeenCalledWith("/api/bots/bot-1/read", expect.objectContaining({ method: "POST" }));
    expect(refreshNeedsYouMock).toHaveBeenCalled();
  });

  it("opens a room's data result on its own bot, not the room", () => {
    render([
      item({
        id: "r1", kind: "result", title: "Room sales", detail: "Room",
        target: {
          type: "result",
          entry: { id: "data:m1", kind: "data", title: "Room sales", detail: "Room", botId: "g-1", resultBotId: "bot-2", threadId: "tg", messageId: "m1", at: NOW, cardId: "c9" },
        },
      }),
    ]);
    click(button("Room sales"));
    expect(dispatched).toContainEqual({ type: "openDataResult", botId: "bot-2", cardId: "c9" });
  });

  it("switches the review to the week and shows the empty line when nothing happened", () => {
    render([]);
    expect(text()).toContain("Nothing happened yet in this period.");
    expect(text()).toContain("Nothing here yet");
    click(button("This week"));
    expect(text()).toContain("Nothing happened yet in this period.");
  });

  it("flags a missing admin log and links to the full log and spending", () => {
    render([item({ id: "d1" })], "load");
    expect(text()).toContain("Decisions and changes couldn't be loaded");
    expect(text()).toContain("Couldn't load decisions and changes.");
    click(button("See the full log"));
    expect(dispatched).toContainEqual({ type: "toggleAppSettings", open: true, section: "activity" });
    click(button("Spending"));
    expect(dispatched).toContainEqual({ type: "toggleAppSettings", open: true, section: "ai-models" });
  });
});
