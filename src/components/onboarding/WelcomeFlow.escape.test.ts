// @vitest-environment happy-dom
// Escape inside a dialog open over the welcome (the New Bot dialog) closes that dialog, not the welcome.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ onDone: vi.fn(), dispatch: vi.fn() }));

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state: { ...actual.initialState, bots: [], config: null }, dispatch: mocks.dispatch }),
    api: vi.fn(),
  };
});
vi.mock("@/lib/analytics", () => ({ setEmailGateDone: vi.fn(), track: vi.fn() }));
vi.mock("@/lib/default-bot", () => ({
  myDefaultBot: () => null,
  chiefStepFits: () => false,
  setChiefStepOpen: vi.fn(),
  useViewerEmail: () => "",
}));
vi.mock("@/lib/welcome-draft", () => ({
  clearWelcomeDraft: vi.fn(),
  readWelcomeDraft: () => null,
  saveWelcomeDraft: vi.fn(),
}));
vi.mock("./FirstWinBeat", () => ({
  FirstWinBeat: () => createElement("div", { role: "dialog", "aria-label": "New bot" },
    createElement("input", { type: "text", "aria-label": "Bot name" })),
}));
vi.mock("./MeetScreen", () => ({ MeetScreen: () => createElement("div", null, "Meet") }));
vi.mock("./ChiefIntro", () => ({ ChiefIntro: () => null }));
vi.mock("./WelcomeGate", () => ({ localDesktopPage: () => false }));

const { WelcomeFlow } = await import("./WelcomeFlow");

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  mocks.onDone.mockClear();
  mocks.dispatch.mockClear();
});

afterEach(() => {
  flushSync(() => root.unmount());
  container.remove();
});

function renderFirstBeat(): void {
  flushSync(() => root.render(createElement(WelcomeFlow, { onDone: mocks.onDone, initialBeat: "first" })));
}

function escapeOn(target: Element): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
}

describe("WelcomeFlow Escape", () => {
  it("ignores Escape from a dialog open over the first-job screen", () => {
    renderFirstBeat();
    const input = container.querySelector<HTMLInputElement>('[role="dialog"] input')!;
    expect(input).not.toBeNull();
    input.focus();
    escapeOn(input);
    expect(mocks.onDone).not.toHaveBeenCalled();
  });

  it("finishes onboarding on Escape from the first-job screen itself", () => {
    renderFirstBeat();
    const welcome = container.querySelector<HTMLElement>('[data-welcome="first"]')!;
    expect(welcome).not.toBeNull();
    escapeOn(welcome);
    expect(mocks.onDone).toHaveBeenCalledWith(null);
  });
});
