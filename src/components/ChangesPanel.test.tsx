// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { Bot } from "@/state/store";
import type { RecentCommitsResponse } from "../../shared/git-commits.ts";

const fixture = vi.hoisted(() => ({ api: vi.fn(), dispatch: vi.fn() }));
vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return { ...actual, api: (...args: unknown[]) => fixture.api(...args), useStore: () => ({ dispatch: fixture.dispatch }) };
});

import { ChangesPanel } from "./ChangesPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const COMMITS: RecentCommitsResponse = {
  state: "ok", folder: "/workspace",
  commits: [
    { hash: "b".repeat(40), shortHash: "bbbbbbb", message: "Add the login page", at: Math.floor(Date.now() / 1000) - 3600,
      files: [{ path: "app.js", added: 444, removed: 5 }, { path: "style.css", added: 587, removed: 13 }],
      added: 1031, removed: 18 },
    { hash: "a".repeat(40), shortHash: "aaaaaaa", message: "First version", at: Math.floor(Date.now() / 1000) - 86400,
      files: [{ path: "app.js", added: 120, removed: 0 }], added: 120, removed: 0 },
  ],
};
const bot = (over: Partial<Bot> = {}) => ({ id: "scout", threadId: "thread-1", name: "Scout", messages: [], ...over }) as Bot;

let host: HTMLDivElement;
let root: Root;
const render = (value: Bot) => flushSync(() => root.render(createElement(ChangesPanel, { bot: value })));
const text = () => host.textContent ?? "";
const ticks = async (n = 10) => { for (let i = 0; i < n; i++) await Promise.resolve(); };
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};
const button = (label: string) => [...host.querySelectorAll("button")].find((node) => node.textContent?.trim() === label) ?? null;

beforeEach(() => {
  setLocale("en");
  fixture.api.mockReset();
  fixture.dispatch.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe("ChangesPanel", () => {
  it("renders commits newest first, each as a plain per-file diff summary with totals", async () => {
    fixture.api.mockResolvedValue(COMMITS);
    render(bot());
    await vi.waitFor(() => expect(text()).toContain("Add the login page"));
    expect(text()).toContain("What shipped");
    expect(text()).toContain("2 files changed · +1031 −18");
    expect(text()).toContain("app.js");
    expect(text()).toContain("+444 −5");
    expect(text()).toContain("style.css");
    expect(text()).toContain("1 file changed · +120 −0");
    expect(text().indexOf("Add the login page")).toBeLessThan(text().indexOf("First version"));
    expect(text()).toContain("Your files stay on this computer.");
    expect(fixture.api).toHaveBeenCalledWith("/api/git/recent-commits?threadId=thread-1&limit=20");
  });

  it("asks the bot to review a change in chat, then marks it asked", async () => {
    fixture.api.mockResolvedValue(COMMITS);
    render(bot());
    await vi.waitFor(() => expect(button("Ask AI to review")).not.toBeNull());
    click(button("Ask AI to review"));
    await ticks();
    expect(fixture.dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: "send", botId: "scout", threadId: "thread-1",
      text: expect.stringContaining("bbbbbbb"),
    }));
    expect(fixture.dispatch.mock.calls[0]![0].text).toContain("Add the login page");
    expect(fixture.dispatch.mock.calls[0]![0].text).toContain("app.js (+444 −5)");
    await vi.waitFor(() => expect(button("Asked")).not.toBeNull());
  });

  it("shows the teaching empty state for a folder with no repository, with one action that asks the bot to set it up", async () => {
    fixture.api.mockResolvedValue({ state: "not-a-repo", folder: "/workspace" } satisfies RecentCommitsResponse);
    render(bot());
    await vi.waitFor(() => expect(text()).toContain("Changes appear here once this folder is a Git repo."));
    click(button("Ask Scout to set up Git here"));
    expect(fixture.dispatch).toHaveBeenCalledWith(expect.objectContaining({
      type: "send", botId: "scout", threadId: "thread-1",
      text: expect.stringContaining("set up Git"),
    }));
  });

  it("says when there are no changes yet, and when the chat has no working folder", async () => {
    fixture.api.mockResolvedValue({ state: "ok", folder: "/workspace", commits: [] } satisfies RecentCommitsResponse);
    render(bot());
    await vi.waitFor(() => expect(text()).toContain("No changes yet."));
    fixture.api.mockResolvedValue({ state: "no-folder" } satisfies RecentCommitsResponse);
    render(bot({ threadId: "thread-2" }));
    await vi.waitFor(() => expect(text()).toContain("no working folder"));
  });

  it("shows an error with a retry when the list cannot load", async () => {
    fixture.api.mockRejectedValueOnce(new Error("down"));
    fixture.api.mockResolvedValue(COMMITS);
    render(bot());
    await vi.waitFor(() => expect(text()).toContain("Couldn't load the changes."));
    click(button("Try again"));
    await vi.waitFor(() => expect(text()).toContain("Add the login page"));
    expect(fixture.api).toHaveBeenCalledTimes(2);
  });
});
