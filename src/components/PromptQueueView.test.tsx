// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { PROMPT_QUEUE_KEY } from "@/lib/prompt-queue";

const dispatched: unknown[] = [];
const opened: unknown[] = [];
const state = {
  bots: [
    {
      id: "bot-1",
      name: "Atlas",
      threadId: "thread-main",
      tasks: [
        { threadId: "thread-main", title: "Main chat" },
        { threadId: "thread-2", title: "Launch plan", projectId: "proj-1" },
      ],
      projects: [{ id: "proj-1", name: "Launch" }],
    },
  ],
};

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state, dispatch: (action: unknown) => { dispatched.push(action); } }),
    openThread: (...args: unknown[]) => { opened.push(args); },
  };
});

vi.mock("@/lib/thread-preferences", () => ({ useShowThreads: () => false }));

const { PromptQueueView } = await import("./PromptQueueView");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";

beforeEach(() => {
  setLocale("en");
  dispatched.length = 0;
  opened.length = 0;
  localStorage.removeItem(PROMPT_QUEUE_KEY);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function render() {
  await act(async () => {
    root.render(createElement(PromptQueueView));
  });
}

function setTextarea(value: string) {
  const area = host.querySelector("#prompt-queue-prompt") as HTMLTextAreaElement;
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setter.call(area, value);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("PromptQueueView", () => {
  it("starts empty and adds a card without sending anything", async () => {
    await render();
    expect(text()).toContain("Prompt queue");
    expect(text()).toContain("Nothing queued.");
    setTextarea("Draft the launch post");
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent === "Add to queue") as HTMLButtonElement;
    await act(async () => {
      add.click();
    });
    expect(text()).toContain("Draft the launch post");
    expect(text()).toContain("New session with Atlas");
    expect(dispatched).toEqual([]);
    expect(JSON.parse(localStorage.getItem(PROMPT_QUEUE_KEY) ?? "[]")).toHaveLength(1);
  });

  it("Play drains a new-session card into newTask then send, and records where it went", async () => {
    await render();
    setTextarea("Draft the launch post");
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent === "Add to queue") as HTMLButtonElement;
    await act(async () => {
      add.click();
    });
    const play = host.querySelector('button[aria-label="Play Draft the launch post"]') as HTMLButtonElement;
    await act(async () => {
      play.click();
    });
    expect(dispatched).toEqual([
      { type: "newTask", botId: "bot-1" },
      { type: "send", botId: "bot-1", text: "Draft the launch post" },
    ]);
    expect(text()).toContain("Sent · 1");
    expect(text()).toContain("New session with Atlas");
    const stored = JSON.parse(localStorage.getItem(PROMPT_QUEUE_KEY) ?? "[]") as { status: string; drainedTo: string }[];
    expect(stored[0]).toMatchObject({ status: "drained", drainedTo: "New session with Atlas" });
  });

  it("Play drains an existing-session card by opening its thread first", async () => {
    localStorage.setItem(PROMPT_QUEUE_KEY, JSON.stringify([
      { id: "pq-1", prompt: "Continue the plan", botId: "bot-1", mode: "existing-session", threadId: "thread-2", projectId: null, profileId: null, status: "queued", createdAt: 1000, drainedAt: null, drainedTo: null },
    ]));
    await render();
    expect(text()).toContain("Launch plan with Atlas");
    const play = host.querySelector('button[aria-label="Play Continue the plan"]') as HTMLButtonElement;
    await act(async () => {
      play.click();
    });
    expect(opened).toHaveLength(1);
    expect(dispatched).toEqual([{ type: "send", botId: "bot-1", text: "Continue the plan", threadId: "thread-2" }]);
    expect(text()).toContain("Sent · 1");
  });

  it("requeues a drained card", async () => {
    localStorage.setItem(PROMPT_QUEUE_KEY, JSON.stringify([
      { id: "pq-1", prompt: "Continue the plan", botId: "bot-1", mode: "new-session", threadId: null, projectId: null, profileId: null, status: "drained", createdAt: 1000, drainedAt: 2000, drainedTo: "New session with Atlas" },
    ]));
    await render();
    expect(text()).toContain("Sent · 1");
    const requeue = host.querySelector('button[aria-label="Queue Continue the plan again"]') as HTMLButtonElement;
    await act(async () => {
      requeue.click();
    });
    expect(text()).toContain("Queued · 1");
    expect(text()).toContain("Nothing sent yet.");
  });
});
