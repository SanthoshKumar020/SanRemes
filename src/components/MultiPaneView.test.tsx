// @vitest-environment happy-dom
import { createElement, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ state: {} as Record<string, unknown>, dispatch: vi.fn() }));
vi.mock("@/state/store", () => ({ useStore: () => store, currentTaskBot: (bot: object) => bot }));
vi.mock("./ChatView", () => ({ ChatView: () => createElement("div", { "data-tour": "composer" }, createElement("textarea")) }));
vi.mock("./GroupView", () => ({ GroupView: () => createElement("div", { "data-tour": "composer" }, createElement("textarea")) }));
vi.mock("./HandoffExchange", () => ({ HandoffExchangeHost: ({ children }: { children: ReactNode }) => children }));

import { MultiPaneView } from "./MultiPaneView";

function pane(threadId: string, title: string, loading = false) {
  return { kind: "bot" as const, ownerId: "B", threadId, messages: [], activeLeafId: null, loading, loadId: `load-${threadId}`, loadFailed: false };
}

function renderPanes(threadIds: string[]) {
  const owner = { id: "B", name: "Bee", tasks: threadIds.map((threadId, index) => ({ threadId, title: `Thread ${index + 1}` })) };
  store.state = { panes: { panes: threadIds.map((threadId) => pane(threadId, "")), activeId: threadIds[0] ?? null }, bots: [owner], groups: [] };
  store.dispatch.mockClear();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  flushSync(() => root.render(createElement(MultiPaneView)));
  return { container, root };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("shows each pane's title side by side with a separator between them", () => {
  const { container, root } = renderPanes(["t1", "t2"]);
  try {
    expect(container.querySelectorAll("section[data-pane]")).toHaveLength(2);
    expect(container.textContent).toContain("Thread 1");
    expect(container.textContent).toContain("Thread 2");
    expect(container.textContent).toContain("Bee");
    const separator = container.querySelector('[role="separator"]');
    expect(separator?.getAttribute("aria-label")).toBe("Resize panes");
    expect(separator?.getAttribute("aria-valuenow")).toBe("50");
  } finally {
    flushSync(() => root.unmount());
    container.remove();
  }
});

it("a single pane has no separator", () => {
  const { container, root } = renderPanes(["t1"]);
  try {
    expect(container.querySelector('[role="separator"]')).toBeNull();
  } finally {
    flushSync(() => root.unmount());
    container.remove();
  }
});

it("the close button closes its pane", () => {
  const { container, root } = renderPanes(["t1", "t2"]);
  try {
    const buttons = container.querySelectorAll('button[aria-label="Close pane"]');
    expect(buttons).toHaveLength(2);
    (buttons[1] as HTMLButtonElement).click();
    expect(store.dispatch).toHaveBeenCalledWith({ type: "closePane", threadId: "t2" });
  } finally {
    flushSync(() => root.unmount());
    container.remove();
  }
});

it("pressing a pane focuses it", () => {
  const { container, root } = renderPanes(["t1", "t2"]);
  try {
    const sections = container.querySelectorAll("section[data-pane]");
    (sections[1] as HTMLElement).dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(store.dispatch).toHaveBeenCalledWith({ type: "focusPane", threadId: "t2" });
  } finally {
    flushSync(() => root.unmount());
    container.remove();
  }
});

it("a loading pane says so instead of showing its chat", () => {
  const owner = { id: "B", name: "Bee", tasks: [{ threadId: "t1", title: "Thread 1" }] };
  store.state = { panes: { panes: [pane("t1", "", true)], activeId: "t1" }, bots: [owner], groups: [] };
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    flushSync(() => root.render(createElement(MultiPaneView)));
    expect(container.textContent).toContain("Loading conversation…");
  } finally {
    flushSync(() => root.unmount());
    container.remove();
  }
});
