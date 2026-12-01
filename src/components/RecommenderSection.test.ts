// @vitest-environment happy-dom
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PREBUILT_SYSTEMS } from "../../server/systems/prebuilt";
import { setLocale } from "@/lib/i18n";
import type { Action, AppState, Bot } from "@/state/store";

let state: AppState;
let dispatched: Action[] = [];
const openBotMock = vi.fn();
const attachThreadMock = vi.fn(async (..._args: unknown[]) => {});
const fetchMock = vi.fn();
const fileAttachmentFromFileMock = vi.fn(async (..._args: [file: File, anyType?: boolean]) => ({
  kind: "file" as const, id: "att-1", path: "/files/messy-sales.csv", name: "messy-sales.csv", size: 900,
}));

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state, dispatch: (action: Action) => { dispatched.push(action); } }),
    openBot: (...args: Parameters<typeof actual.openBot>) => openBotMock(...args),
  };
});
vi.mock("@/lib/systems", () => ({
  attachThread: (...args: unknown[]) => attachThreadMock(...args),
  useSystems: () => ({
    systems: PREBUILT_SYSTEMS.map((system) => ({ id: system.id, name: system.name, description: system.description, builtin: true })),
    botDefaults: {}, threadAttachments: {}, loading: false, error: false, refresh: async () => ({}),
  }),
}));
vi.mock("@/lib/composer-attachments", async (original) => {
  const actual = await original<typeof import("@/lib/composer-attachments")>();
  return { ...actual, fileAttachmentFromFile: (...args: Parameters<typeof actual.fileAttachmentFromFile>) => fileAttachmentFromFileMock(...args) };
});
vi.mock("./lazy-screens", () => ({
  NewBotDialog: (props: { readyBotId?: string; onClose: () => void; onCreated?: (bot: Bot) => void }) =>
    createElement("div", { "data-new-bot-dialog": props.readyBotId ?? "" },
      createElement("button", { onClick: () => { props.onCreated?.(makeBot({ id: "bot-new", threadId: "thread-new", name: "New" })); props.onClose(); } }, "Create"),
      createElement("button", { onClick: props.onClose }, "Close dialog")),
}));

const { RecommenderSection } = await import("./RecommenderSection");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const makeBot = (over: Record<string, unknown> = {}): Bot => ({
  id: "bot-1", threadId: "thread-1", name: "Ada", title: "", description: "",
  hidden: false, messages: [], tasks: [], activity: undefined, yourAccess: "edit",
  modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
  ...over,
}) as unknown as Bot;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const rowButton = (name: string) => {
  const row = [...host.querySelectorAll("li")].find((li) => li.textContent?.includes(name));
  return row?.querySelector("button") ?? null;
};
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};
const typeQuery = (value: string) => {
  const input = host.querySelector("#recommender-query") as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
  flushSync(() => { setter.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
};

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  dispatched = [];
  openBotMock.mockClear();
  attachThreadMock.mockClear();
  attachThreadMock.mockImplementation(async (..._args: unknown[]) => {});
  fileAttachmentFromFileMock.mockClear();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    headers: { get: (name: string) => (name === "content-type" ? "text/csv" : null) },
    text: async () => "order_id,date,product\n1001,2026-11-02,Wireless Mouse\n",
  });
  vi.stubGlobal("fetch", fetchMock);
  state = { ...initialState, connected: true, hydrated: true, bots: [makeBot()], selectedId: "bot-1" };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function render() {
  flushSync(() => root.render(createElement(RecommenderSection)));
}

describe("RecommenderSection", () => {
  it("asks the question and lists the finished jobs", () => {
    render();
    expect(text()).toContain("What do you want to achieve?");
    expect(text()).toContain("Start with a finished job");
    for (const name of ["Ship a feature", "Weekly finance review", "Launch a campaign", "Clean up a messy CSV", "Weekly review of what your bots did", "Plan next week's posts", "Review my code"]) {
      expect(text()).toContain(name);
    }
  });

  it("Start is a secondary action and stays disabled with nothing to match", () => {
    render();
    expect(host.querySelectorAll(".ui-button-primary")).toHaveLength(0);
    const start = host.querySelector("form button[type=submit]") as HTMLButtonElement;
    expect(start.textContent).toContain("Start");
    expect(start.disabled).toBe(true);
    typeQuery("zxqv jklm");
    expect((host.querySelector("form button[type=submit]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("Start begins the top suggestion in a new chat", async () => {
    render();
    typeQuery("review my spending");
    const start = host.querySelector("form button[type=submit]") as HTMLButtonElement;
    expect(start.disabled).toBe(false);
    await act(async () => {
      click(start);
      await Promise.resolve();
      await Promise.resolve();
    });
    const created = dispatched.find((action) => action.type === "newBot");
    expect(created).toBeDefined();
    await (created as { onCreated?: (bot: Bot) => void }).onCreated?.(makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo" }));
    await Promise.resolve();
    await Promise.resolve();
    expect(attachThreadMock).toHaveBeenCalledWith("thread-2", "system-personal-finance");
    expect(openBotMock).toHaveBeenCalled();
  });

  it("suggests the finance team for a spending review", () => {
    render();
    typeQuery("review my spending");
    expect(text()).toContain("Suggested for you");
    expect(text()).toContain("Personal Finance");
    expect(text()).toContain("Budget, debt, emergency fund");
    expect(text()).not.toContain("I couldn't tell what you want to do");
  });

  it("says what a suggested bot is best for, before it is used", () => {
    render();
    typeQuery("clean up this CSV and load it into our data warehouse");
    expect(text()).toContain("Suggested for you");
    expect(text()).toContain("Data Engineer");
    expect(text()).toContain("Best for: Design a medallion lakehouse for our orders data");
  });

  it("asks for clearer words instead of guessing", () => {
    render();
    typeQuery("zxqv jklm");
    expect(text()).toContain("I couldn't tell what you want to do from that.");
    expect(text()).not.toContain("Suggested for you");
  });

  it("starting a team job opens a new chat, attaches the team and sends its first step", async () => {
    render();
    click(rowButton("Ship a feature"));
    await Promise.resolve();
    await Promise.resolve();
    const created = dispatched.find((action) => action.type === "newBot");
    expect(created).toBeDefined();
    expect(attachThreadMock).not.toHaveBeenCalled();
    await (created as { onCreated?: (bot: Bot) => void }).onCreated?.(makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo" }));
    await Promise.resolve();
    await Promise.resolve();
    expect(attachThreadMock).toHaveBeenCalledWith("thread-2", "system-engineering-team");
    expect(dispatched).toContainEqual({
      type: "send", botId: "bot-2",
      text: "Plan and build the next small feature in this project: scope it first, implement it, then review it and tell me what shipped and what still needs checking.\n\nWhen you reply, end with [done] if the job is finished, or [needs-input] if you need something from me first.",
      threadId: "thread-2",
    });
    expect(openBotMock).toHaveBeenCalled();
  });

  it("starting a bot job opens the review and sends its first step with the sample attached on create", async () => {
    render();
    click(rowButton("Clean up a messy CSV"));
    expect(document.querySelector("[data-new-bot-dialog]")?.getAttribute("data-new-bot-dialog")).toBe("agency-data-engineer");
    await act(async () => {
      click([...document.querySelectorAll("button")].find((one) => one.textContent?.trim() === "Create") ?? null);
      for (let i = 0; i < 10; i++) await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledWith("/samples/messy-sales.csv");
    expect(dispatched).toContainEqual({
      type: "send", botId: "bot-new",
      text: "Here's a sample messy sales file I attached. Clean it up and give me back a tidy table, and tell me what was wrong with it.\n\n<attached-file path=\"/files/messy-sales.csv\" name=\"messy-sales.csv\" />",
      threadId: "thread-new",
    });
    expect(openBotMock).toHaveBeenCalled();
    expect(document.querySelector("[data-new-bot-dialog]")).toBeNull();
  });

  it("starting a bot job sends nothing when the sample cannot load, and still opens the chat", async () => {
    fetchMock.mockResolvedValue({ ok: false, headers: { get: () => "text/csv" }, text: async () => "" });
    render();
    click(rowButton("Clean up a messy CSV"));
    await act(async () => {
      click([...document.querySelectorAll("button")].find((one) => one.textContent?.trim() === "Create") ?? null);
      for (let i = 0; i < 10; i++) await Promise.resolve();
    });
    expect(dispatched.filter((action) => action.type === "send")).toEqual([]);
    expect(openBotMock).toHaveBeenCalled();
  });

  it("a suggested bot opens the review without sending anything on create", () => {
    render();
    typeQuery("clean up this csv");
    expect(text()).toContain("Data Engineer");
    const suggestion = [...host.querySelectorAll("li")].find((li) => li.textContent?.includes("Data Engineer"));
    click(suggestion?.querySelector("button") ?? null);
    expect(document.querySelector("[data-new-bot-dialog]")?.getAttribute("data-new-bot-dialog")).toBe("agency-data-engineer");
    click([...document.querySelectorAll("button")].find((one) => one.textContent?.trim() === "Create") ?? null);
    expect(dispatched.filter((action) => action.type === "send")).toEqual([]);
  });

  it("a team job with no bot creates one first, then attaches the team", async () => {
    state = { ...state, bots: [] };
    render();
    click(rowButton("Ship a feature"));
    const created = dispatched.find((action) => action.type === "newBot");
    expect(created).toBeDefined();
    expect(attachThreadMock).not.toHaveBeenCalled();
    await (created as { onCreated?: (bot: Bot) => void }).onCreated?.(makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo" }));
    await Promise.resolve();
    await Promise.resolve();
    expect(attachThreadMock).toHaveBeenCalledWith("thread-2", "system-engineering-team");
    expect(dispatched).toContainEqual(expect.objectContaining({ type: "send", botId: "bot-2" }));
  });

  it("a failed team start says so and offers a retry", async () => {
    attachThreadMock.mockRejectedValue(new Error("down"));
    render();
    await act(async () => {
      click(rowButton("Ship a feature"));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const created = dispatched.find((action) => action.type === "newBot");
    expect(created).toBeDefined();
    await act(async () => {
      await (created as { onCreated?: (bot: Bot) => void }).onCreated?.(makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo" }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(text()).toContain("Could not start that chat. Try again.");
  });
});
