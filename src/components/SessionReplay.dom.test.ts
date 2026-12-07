// @vitest-environment happy-dom
// Session replay: step through a chat's recorded browser screenshots and branch from a step.
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { Action, AppState } from "@/state/store";

const startInChat = vi.hoisted(() => vi.fn());
const dispatched: Action[] = [];
const apiMock = vi.fn(async (..._args: unknown[]): Promise<unknown> => ({ steps: [] }));

vi.mock("@/lib/clarity-create", () => ({
  currentComposerDraftId: () => "bot:b1:t1",
  startInChat,
}));
vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({
      state: { activeView: "chat", selectedId: "b1", groups: [], bots: [{ id: "b1", threadId: "t1" }] } as unknown as AppState,
      dispatch: (action: Action) => {
        dispatched.push(action);
      },
    }),
    api: (...args: Parameters<typeof actual.api>) => apiMock(...args),
  };
});

const { SessionReplay } = await import("./SessionReplay");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const steps = {
  steps: [
    { step: 1, at: 1000, action: "Opened example.com", ok: true, imageUrl: "/api/threads/t1/evidence/g1/step-000001.jpg" },
    { step: 2, at: 2000, action: "Clicked the pricing link", ok: true, imageUrl: "/api/threads/t1/evidence/g1/step-000002.jpg" },
    { step: 3, at: 3000, action: "Filled the search box", ok: false, imageUrl: null },
  ],
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  setLocale("en");
  dispatched.length = 0;
  startInChat.mockClear();
  apiMock.mockReset();
  apiMock.mockImplementation(async () => steps);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

async function renderReplay() {
  await act(async () => {
    root.render(createElement(SessionReplay, { bot: { id: "b1", threadId: "t1", name: "Ada" } }));
  });
  await act(async () => {
    await Promise.resolve();
  });
}

const text = () => host.textContent ?? "";
const click = async (label: string) => {
  const target = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.includes(label));
  expect(target, `button ${label}`).toBeDefined();
  await act(async () => {
    target!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};

describe("SessionReplay", () => {
  it("shows the first step's screenshot and action, then steps forward", async () => {
    await renderReplay();
    expect(host.querySelector("img")?.getAttribute("src")).toBe("/api/threads/t1/evidence/g1/step-000001.jpg");
    expect(host.querySelector("img")?.getAttribute("alt")).toBe("Opened example.com");
    expect(text()).toContain("Step 1 of 3");
    await click("Next step");
    expect(host.querySelector("img")?.getAttribute("alt")).toBe("Clicked the pricing link");
    expect(text()).toContain("Step 2 of 3");
  });

  it("says when a step has no screenshot and did not finish", async () => {
    await renderReplay();
    await click("Next step");
    await click("Next step");
    expect(text()).toContain("No screenshot for this step");
    expect(text()).toContain("This step did not finish");
  });

  it("branches from the step on screen, leading the chat's composer and closing the panel", async () => {
    await renderReplay();
    await click("Next step");
    await click("Branch from here");
    expect(startInChat).toHaveBeenCalledWith("bot:b1:t1", "Continue from step 2: Clicked the pricing link");
    expect(dispatched).toContainEqual({ type: "toggleComputer", open: false });
    expect(text()).toContain("Continuing from step 2 in the chat.");
  });

  it("says plainly when the chat has no recorded steps", async () => {
    apiMock.mockImplementation(async () => ({ steps: [] }));
    await renderReplay();
    expect(text()).toContain("No recorded browser steps in this chat yet");
  });
});
