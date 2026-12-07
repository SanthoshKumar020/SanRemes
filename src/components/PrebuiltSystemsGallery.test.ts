// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { Action, AppState, Bot } from "@/state/store";
import type { SystemRecord } from "@/lib/systems";

let state: AppState;
let dispatched: Action[] = [];
const openBotMock = vi.fn();
const attachThreadMock = vi.fn(async (..._args: unknown[]) => {});
let systemsData: { systems: SystemRecord[]; loading: boolean; error: boolean } = { systems: [], loading: false, error: false };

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
  useSystems: () => ({ ...systemsData, botDefaults: {}, threadAttachments: {}, refresh: async () => systemsData }),
}));

const { PrebuiltSystemsGallery, orderPrebuiltSystems } = await import("./PrebuiltSystemsGallery");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SYSTEM = (id: string, name: string, description: string, builtin = true): SystemRecord => ({
  id, name, description, objective: "", instructions: "", contextSources: [], outputFormat: { kind: "text" }, allowedTools: [],
  builtin, version: 1, createdAt: 0, updatedAt: 0,
}) as SystemRecord;

const makeBot = (over: Record<string, unknown> = {}): Bot => ({
  id: "bot-1", threadId: "thread-1", name: "Ada", title: "", description: "",
  hidden: false, messages: [], tasks: [], activity: undefined, yourAccess: "edit",
  modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
  ...over,
}) as unknown as Bot;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const render = (props?: { limit?: number }) => {
  flushSync(() => root.render(createElement(PrebuiltSystemsGallery, props)));
};
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((one) => one.textContent?.trim() === label) ?? null;
const useButton = (name: string) =>
  [...host.querySelectorAll("button")].find((one) => one.textContent?.trim() === "Use in chat" && one.closest("article")?.textContent?.includes(name)) ?? null;

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  dispatched = [];
  openBotMock.mockClear();
  attachThreadMock.mockClear();
  attachThreadMock.mockImplementation(async (..._args: unknown[]) => {});
  systemsData = {
    systems: [
      SYSTEM("system-job-application", "Job Application", "Data Engineer hunt: truthful experience, in-band roles only."),
      SYSTEM("system-game-dev-team", "Game Dev Team", "Game dev crew: one vertical slice at a time."),
      SYSTEM("system-tamil-reel-script", "Tamil Reel Script", "Simple, emotional Tamil stories."),
      SYSTEM("system-custom", "My Custom System", "Something of my own.", false),
    ],
    loading: false,
    error: false,
  };
  state = { ...initialState, connected: true, hydrated: true, bots: [makeBot()], selectedId: "bot-1" };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

describe("orderPrebuiltSystems", () => {
  it("puts the game dev team and the creative teams first", () => {
    const ordered = orderPrebuiltSystems(systemsData.systems);
    expect(ordered.map((system) => system.id)).toEqual([
      "system-game-dev-team",
      "system-tamil-reel-script",
      "system-job-application",
      "system-custom",
    ]);
  });
});

describe("PrebuiltSystemsGallery", () => {
  it("lists the built-in teams with their plain-words descriptions, featured first", () => {
    render();
    expect(text()).toContain("Featured");
    expect(text()).toContain("Game Dev Team");
    expect(text()).toContain("Game dev crew: one vertical slice at a time.");
    expect(text()).toContain("Job Application");
    expect(text()).not.toContain("My Custom System");
    expect(text().indexOf("Game Dev Team")).toBeLessThan(text().indexOf("Job Application"));
  });

  it("limit shows only the flagship teams", () => {
    render({ limit: 3 });
    expect(text()).toContain("Game Dev Team");
    expect(text()).toContain("Tamil Reel Script");
    expect(text()).not.toContain("Job Application");
    expect(text()).not.toContain("Featured");
  });

  it("use in chat attaches the team and opens the bot", async () => {
    render();
    click(useButton("Game Dev Team"));
    await Promise.resolve();
    await Promise.resolve();
    expect(attachThreadMock).toHaveBeenCalledWith("thread-1", "system-game-dev-team");
    expect(openBotMock).toHaveBeenCalled();
  });

  it("use in chat creates a bot when there is none", () => {
    state = { ...state, bots: [] };
    render();
    click(useButton("Game Dev Team"));
    expect(dispatched).toContainEqual({ type: "newBot" });
    expect(attachThreadMock).not.toHaveBeenCalled();
  });

  it("a failed start says so instead of opening the chat", async () => {
    attachThreadMock.mockRejectedValueOnce(new Error("no"));
    render();
    click(useButton("Game Dev Team"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Could not start that chat. Try again.");
    expect(openBotMock).not.toHaveBeenCalled();
  });

  it("loading, error and empty states are one line", () => {
    systemsData = { systems: [], loading: true, error: false };
    render();
    expect(text()).toContain("Loading…");
    systemsData = { systems: [], loading: false, error: true };
    render();
    expect(text()).toContain("Could not load ready teams. Try again.");
    expect(button("Try again")).not.toBeNull();
    systemsData = { systems: [], loading: false, error: false };
    render();
    expect(text()).toContain("No ready teams yet.");
  });
});
