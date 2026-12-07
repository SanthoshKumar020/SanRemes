// @vitest-environment happy-dom
// Opening a search hit previews it read-only: one GET, no dispatch, no branch change. Only the explicit
// "Continue from this version" lands on it, and only then does the branch switch.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { AppState, Bot, Message } from "@/state/store";

const fixture = vi.hoisted(() => ({
  api: vi.fn(),
  dispatch: vi.fn(),
  state: {} as AppState,
  onClose: vi.fn(),
  onLanded: vi.fn(),
}));
vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    api: (...args: unknown[]) => fixture.api(...args),
    useStore: () => ({ state: fixture.state, dispatch: fixture.dispatch }),
  };
});
vi.mock("@/lib/thread-preferences", () => ({ useShowThreads: () => true }));

const { SearchHitPreviewDialog } = await import("./SearchHitPreview");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const message = (n: number): Message => ({ id: `m${n}`, role: "bot", kind: "text", text: `message ${n}`, at: n } as unknown as Message);
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => message(from + index));
const bot = {
  id: "scout", name: "Scout", threadId: "t", tasks: [], messages: range(400, 600), hasMore: true,
} as unknown as Bot;
const hit = (over: Record<string, unknown> = {}) => ({
  botId: "scout", threadId: "t", name: "Scout", role: "bot" as const, kind: "text", at: 50,
  snippet: "message 50", matchStart: 0, matchLength: 7, onActivePath: false, messageId: "m50", ...over,
});

let host: HTMLDivElement, root: Root;
const button = (label: string) => [...host.querySelectorAll("button")].find((node) => node.textContent === label);
const show = async (over: Record<string, unknown> = {}) => {
  await act(async () => {
    root.render(createElement(SearchHitPreviewDialog, {
      hit: hit(over), onClose: fixture.onClose, onLanded: fixture.onLanded,
    }));
  });
  await act(async () => {});
};

beforeEach(() => {
  setLocale("en");
  fixture.api.mockReset();
  fixture.dispatch.mockReset();
  fixture.onClose.mockReset();
  fixture.onLanded.mockReset();
  fixture.api.mockImplementation(async (path: string, options?: { method?: string }) => {
    if (options?.method === "POST" && path.includes("active-branch")) return { activeLeafId: "m50" };
    if (path.includes("around=")) return { messages: range(40, 61), hasMore: true, activeLeafId: "m600" };
    return { messages: [], hasMore: false };
  });
  fixture.state = { bots: [bot], groups: [], transcriptGeneration: { t: 3 } } as unknown as AppState;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("opening a search hit", () => {
  it("previews it read-only: one GET, no dispatch, no branch change", async () => {
    await show();
    expect(fixture.api).toHaveBeenCalledExactlyOnceWith("/api/threads/t/messages?around=m50&limit=21");
    expect(fixture.dispatch).not.toHaveBeenCalled();
    expect(host.querySelector("mark")?.textContent).toBe("message");
    expect(host.textContent).toContain("message 50");
    expect(button("Continue from this version")).toBeDefined();
  });

  it("switches the branch only on the explicit continue action", async () => {
    await show();
    await act(async () => { button("Continue from this version")!.click(); });
    expect(fixture.api).toHaveBeenCalledWith("/api/bots/scout/active-branch", expect.objectContaining({ method: "POST" }));
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "threadActive", threadId: "t", activeLeafId: "m50" });
    expect(fixture.onLanded).toHaveBeenCalled();
  });

  it("opens an on-path hit in the chat without touching the branch", async () => {
    await show({ onActivePath: true });
    expect(button("Open in chat")).toBeDefined();
    await act(async () => { button("Open in chat")!.click(); });
    expect(fixture.api.mock.calls.flat().join(" ")).not.toContain("active-branch");
    expect(fixture.onLanded).toHaveBeenCalled();
  });

  it("shows Opening… while the jump loads, then lands", async () => {
    let resolveWindow!: (value: { messages: Message[]; hasMore: boolean; activeLeafId: string }) => void;
    const windowPromise = new Promise<{ messages: Message[]; hasMore: boolean; activeLeafId: string }>((resolve) => { resolveWindow = resolve; });
    fixture.api.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (options?.method === "POST" && path.includes("active-branch")) return { activeLeafId: "m50" };
      if (path.includes("limit=41")) return windowPromise;
      if (path.includes("around=")) return { messages: range(40, 61), hasMore: true, activeLeafId: "m600" };
      return { messages: [], hasMore: false };
    });
    await show();
    await act(async () => { button("Continue from this version")!.click(); });
    expect(button("Opening…")).toBeDefined();
    expect(fixture.onLanded).not.toHaveBeenCalled();
    await act(async () => {
      resolveWindow({ messages: range(40, 61), hasMore: true, activeLeafId: "m600" });
      await windowPromise;
    });
    expect(fixture.onLanded).toHaveBeenCalled();
  });

  it("keeps the preview open when the window comes back without the hit", async () => {
    fixture.api.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (options?.method === "POST" && path.includes("active-branch")) return { activeLeafId: "m50" };
      if (path.includes("limit=41")) return { messages: range(100, 141), hasMore: true, activeLeafId: "m600" };
      if (path.includes("around=")) return { messages: range(40, 61), hasMore: true, activeLeafId: "m600" };
      return { messages: [], hasMore: false };
    });
    await show();
    await act(async () => { button("Continue from this version")!.click(); });
    expect(fixture.onLanded).not.toHaveBeenCalled();
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "error", message: "Couldn't open that message." });
    expect(host.querySelector("[data-search-preview]")).not.toBeNull();
    expect(button("Continue from this version")).toBeDefined();
  });
});
