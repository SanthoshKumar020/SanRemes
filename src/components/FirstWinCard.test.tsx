// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { EMPTY_ONBOARDING, type OnboardingStatus } from "@/lib/onboarding";
import { listSavedTemplates } from "@/lib/saved-templates";
import type { Bot, Message } from "@/state/store";

const mocks = vi.hoisted(() => ({
  state: {} as import("@/state/store").AppState,
  startTemplate: vi.fn(),
  openBot: vi.fn(),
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
    openBot: (...args: unknown[]) => mocks.openBot(...args),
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

const TABLE_REPLY = "Here's your tidy table.\n\n| order_id | date | product |\n| --- | --- | --- |\n| 1001 | 2026-11-02 | Wireless Mouse |";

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
  mocks.openBot.mockClear();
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

  it("shows honest steps while the job is running, with working as the current step", () => {
    render(record());
    const steps = host.querySelector('[data-first-win-steps=""]');
    expect(steps).not.toBeNull();
    expect(steps?.textContent).toContain("Started");
    expect(steps?.textContent).toContain("Working on it");
    expect(steps?.textContent).toContain("Result ready");
    expect(steps?.querySelector('[aria-current="step"]')?.textContent).toContain("Working on it");
  });

  it("shows the win with the reply's first line once the table lands", () => {
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [
          makeMessage({ id: "m-user", role: "user", text: "Clean it up.", at: 1500 }),
          makeMessage({ id: "m-done", role: "bot", text: TABLE_REPLY, at: 2000, turnCompletedAt: 2000 }),
        ],
      })],
    };
    render(record());
    expect(text()).toContain("Done — your messy file is now a tidy table.");
    expect(text()).toContain("Here's your tidy table.");
    expect(button("Try your own CSV")).not.toBeNull();
    expect(button("Start another job")).not.toBeNull();
  });

  it("saves the prompt actually sent, not the built-in template's first step", () => {
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [
          makeMessage({ id: "m-user", role: "user", text: "Clean my own sales file, not the sample.", at: 1500 }),
          makeMessage({ id: "m-done", role: "bot", text: TABLE_REPLY, at: 2000, turnCompletedAt: 2000 }),
        ],
      })],
    };
    render(record());
    click(button("Save as template"));
    expect(listSavedTemplates()).toHaveLength(1);
    expect(listSavedTemplates()[0]?.firstTask).toBe("Clean my own sales file, not the sample.");
    expect(button("Saved as a template")).not.toBeNull();
  });

  it("a ready job leads with seeing the result, in the success card", () => {
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [
          makeMessage({ id: "m-user", role: "user", text: "Clean it up.", at: 1500 }),
          makeMessage({ id: "m-done", role: "bot", text: TABLE_REPLY, at: 2000, turnCompletedAt: 2000 }),
        ],
      })],
    };
    render(record());
    const card = host.querySelector('[data-home-section="first-win"]');
    expect(card?.className).toContain("border-success/40");
    const view = button("See your result");
    expect(view).not.toBeNull();
    expect(view?.className).toContain("ui-button-primary");
    click(view);
    expect(mocks.openBot).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function), expect.objectContaining({ id: "bot-1" }), expect.any(Boolean),
    );
  });

  it("a failed job marks the working step failed, without claiming a result", () => {
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [
          makeMessage({ id: "m-err", role: "bot", kind: "activity", text: "", at: 2000, tool: { name: "error: rate limited" } }),
        ],
      })],
    };
    render(record());
    expect(text()).toContain("Your first job ran into a problem.");
    expect(text()).not.toContain("See your result");
    const steps = host.querySelector('[data-first-win-steps=""]');
    expect(steps?.textContent).toContain("Working on it");
    expect(steps?.textContent).toContain("Result ready");
  });

  it("does not claim the win for a plain reply: asking for the file is needs-input", () => {
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [
          makeMessage({ id: "m-done", role: "bot", text: "Please attach the CSV and I'll clean it up.", at: 2000, turnCompletedAt: 2000 }),
        ],
      })],
    };
    render(record());
    expect(text()).toContain("Your first job needs your file.");
    expect(text()).toContain("Please attach the CSV and I'll clean it up.");
    expect(text()).not.toContain("now a tidy table");
    expect(button("Open chat")).not.toBeNull();
    click(button("Open chat"));
    expect(mocks.openBot).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function), expect.objectContaining({ id: "bot-1" }), expect.any(Boolean),
    );
  });

  it("a sample that could not load shows needs-input with an attach action", () => {
    render(record({
      firstWin: { threadId: "thread-1", templateId: "clean-csv", startedAt: 1000, sampleExpected: true, sampleAttached: false },
    }));
    expect(text()).toContain("Your first job needs your file.");
    expect(text()).toContain("The sample file couldn't load");
    expect(button("Attach your CSV")).not.toBeNull();
    click(button("Attach your CSV"));
    expect(mocks.openBot).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function), expect.objectContaining({ id: "bot-1" }), expect.any(Boolean),
    );
  });

  it("a failed turn offers a retry of the same job", () => {
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [
          makeMessage({ id: "m-err", role: "bot", kind: "activity", text: "", at: 2000, tool: { name: "error: rate limited" } }),
        ],
      })],
    };
    render(record());
    expect(text()).toContain("Your first job ran into a problem.");
    expect(button("Try again")).not.toBeNull();
    click(button("Try again"));
    expect(mocks.startTemplate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "clean-csv" }),
      { sample: true },
    );
  });

  it("names another job's outcome instead of the messy file, with no CSV offer", () => {
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [makeMessage({ id: "m-done", role: "bot", text: "Shipped.", at: 2000, turnCompletedAt: 2000, dataResult: { cardId: "c1", botId: "bot-1", title: "Shipped" } })],
      })],
    };
    render(record({ firstWin: { threadId: "thread-1", templateId: "ship-feature", startedAt: 1000 } }));
    expect(text()).toContain("A scoped feature, built and reviewed, with a clear call on whether it is ready to release.");
    expect(text()).not.toContain("messy file");
    expect(button("Try your own CSV")).toBeNull();
    expect(button("Start another job")).not.toBeNull();
  });

  it("says what another job is working on while it runs, not the messy file", () => {
    render(record({ firstWin: { threadId: "thread-1", templateId: "ship-feature", startedAt: 1000 } }));
    expect(text()).toContain("Your first job is running.");
    expect(text()).toContain("It's working on Ship a feature.");
    expect(text()).not.toContain("messy file");
  });

  it("trying your own CSV starts the job with the ask, never the sample", () => {
    mocks.state = {
      ...mocks.state,
      bots: [makeBot({
        messages: [makeMessage({ id: "m-done", role: "bot", text: TABLE_REPLY, at: 2000, turnCompletedAt: 2000 })],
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
        messages: [makeMessage({ id: "m-done", role: "bot", text: TABLE_REPLY, at: 2000, turnCompletedAt: 2000 })],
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
