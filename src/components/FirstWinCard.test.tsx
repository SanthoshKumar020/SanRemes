// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { EMPTY_ONBOARDING, type OnboardingStatus } from "@/lib/onboarding";
import type { Bot, Message } from "@/state/store";

const mocks = vi.hoisted(() => ({
  state: {} as import("@/state/store").AppState,
  startTemplate: vi.fn(),
  onDismiss: vi.fn(),
  startOutcome: {
    startTemplate: (...args: unknown[]) => mocks.startTemplate(...args),
    startRecommendation: vi.fn(),
    systemBusyId: null as string | null,
    useError: "",
    dialog: null,
  },
}));

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state: mocks.state, dispatch: vi.fn() }),
  };
});
vi.mock("@/lib/start-outcome", async (original) => {
  const actual = await original<typeof import("@/lib/start-outcome")>();
  return { ...actual, useStartOutcome: () => mocks.startOutcome };
});

const { FirstWinCard } = await import("./FirstWinCard");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const makeMessage = (over: Record<string, unknown> = {}): Message => ({
  id: "m1", role: "user", kind: "text", text: "Hello", at: 1000, ...over,
}) as unknown as Message;

const makeBot = (over: Record<string, unknown> = {}): Bot => ({
  id: "bot-1", threadId: "thread-1", name: "Ada", title: "", description: "",
  hidden: false, messages: [], tasks: [], activity: undefined, yourAccess: "edit",
  modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
  ...over,
}) as unknown as Bot;

const record = (over: Record<string, unknown> = {}): OnboardingStatus => ({
  ...EMPTY_ONBOARDING,
  firstWin: { threadId: "thread-1", templateId: "clean-csv", startedAt: 1000 },
  ...over,
});

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((one) => one.textContent?.trim() === label) ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  mocks.startTemplate.mockClear();
  mocks.onDismiss.mockClear();
  mocks.state = { ...initialState, bots: [makeBot()], connected: true, hydrated: true };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

function render(win: OnboardingStatus) {
  flushSync(() => root.render(createElement(FirstWinCard, { record: win, onDismiss: mocks.onDismiss })));
}

describe("FirstWinCard", () => {
  it("renders nothing without a first win", () => {
    render(EMPTY_ONBOARDING);
    expect(text()).toBe("");
    expect(host.querySelector('[data-home-section="first-win"]')).toBeNull();
  });

  it("says the job is running until its chat has a finished reply", () => {
    render(record());
    expect(host.querySelector('[data-home-section="first-win"]')).not.toBeNull();
    expect(text()).toContain("Your first job is running.");
    expect(text()).toContain("It's working on your messy file.");
    expect(button("Try your own CSV")).toBeNull();
    expect(button("Start another job")).toBeNull();
  });

  it("shows the win with the reply's first line once it lands", () => {
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [
          makeMessage({ id: "m-user", role: "user", text: "Clean it up.", at: 1500 }),
          makeMessage({ id: "m-done", role: "bot", text: "Here's your tidy table.\nEleven unique orders.", at: 2000, turnCompletedAt: 2000 }),
        ],
      })],
    };
    render(record());
    expect(text()).toContain("Done — your messy file is now a tidy table.");
    expect(text()).toContain("Here's your tidy table.");
    expect(button("Try your own CSV")).not.toBeNull();
    expect(button("Start another job")).not.toBeNull();
  });

  it("names another job's outcome instead of the messy file", () => {
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [makeMessage({ id: "m-done", role: "bot", text: "Shipped.", at: 2000, turnCompletedAt: 2000 })],
      })],
    };
    render(record({ firstWin: { threadId: "thread-1", templateId: "ship-feature", startedAt: 1000 } }));
    expect(text()).toContain("A scoped feature, built and reviewed, with a clear call on whether it is ready to release.");
  });

  it("trying your own CSV starts the job with the ask, never the sample", () => {
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [makeMessage({ id: "m-done", role: "bot", text: "Here's your tidy table.", at: 2000, turnCompletedAt: 2000 })],
      })],
    };
    render(record());
    click(button("Try your own CSV"));
    expect(mocks.startTemplate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "clean-csv" }),
      { sample: false },
    );
  });

  it("starting another job goes back to the recommender", () => {
    const section = document.createElement("section");
    section.setAttribute("data-home-section", "recommender");
    const input = document.createElement("input");
    input.id = "recommender-query";
    section.append(input);
    document.body.append(section);
    const scrollSpy = vi.fn();
    const focusSpy = vi.fn();
    section.scrollIntoView = scrollSpy;
    input.focus = focusSpy;
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [makeMessage({ id: "m-done", role: "bot", text: "Here's your tidy table.", at: 2000, turnCompletedAt: 2000 })],
      })],
    };
    try {
      render(record());
      click(button("Start another job"));
      expect(scrollSpy).toHaveBeenCalledExactlyOnceWith({ behavior: "smooth", block: "start" });
      expect(focusSpy).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    } finally {
      section.remove();
    }
  });

  it("dismisses on one tap", () => {
    render(record());
    click(host.querySelector('[aria-label="Dismiss"]'));
    expect(mocks.onDismiss).toHaveBeenCalledExactlyOnceWith();
  });
});
