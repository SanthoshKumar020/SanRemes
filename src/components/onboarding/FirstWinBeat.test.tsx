// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { ConfigStatus } from "@/state/store";

const mocks = vi.hoisted(() => ({
  state: {} as import("@/state/store").AppState,
  dispatch: vi.fn(),
  startTemplate: vi.fn(),
  onDone: vi.fn(),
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
    useStore: () => ({ state: mocks.state, dispatch: mocks.dispatch }),
  };
});
vi.mock("@/lib/start-outcome", async (original) => {
  const actual = await original<typeof import("@/lib/start-outcome")>();
  return { ...actual, useStartOutcome: () => mocks.startOutcome };
});

const { FirstWinBeat } = await import("./FirstWinBeat");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  mocks.startTemplate.mockClear();
  mocks.onDone.mockClear();
  mocks.state = { ...initialState, config: { postiz: { configured: false } } as unknown as ConfigStatus };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

function render() {
  flushSync(() => root.render(createElement(FirstWinBeat, { onDone: mocks.onDone })));
}

describe("FirstWinBeat", () => {
  it("puts the messy-file job first, ahead of the rest", () => {
    render();
    expect(text()).toContain("Start with a win");
    expect(text()).toContain("Clean up a messy CSV");
    const order = [...host.querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(order[0]).toContain("Clean up a messy CSV");
    expect(order).toHaveLength(7);
  });

  it("starts the messy-file job on one tap", () => {
    render();
    click(rowButton("Clean up a messy CSV"));
    expect(mocks.startTemplate).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "clean-csv" }),
      expect.objectContaining({ sample: true, attachments: [], missingInputs: [] }),
    );
  });

  it("says the posts job needs Postiz first, and waits instead of failing mid-flow", () => {
    render();
    const button = rowButton("Plan next week's posts");
    expect(button?.disabled).toBe(true);
    expect(text()).toContain("Needs Postiz connected first");
    expect(button?.getAttribute("title")).toBe("Needs Postiz connected first");
  });

  it("offers the posts job once Postiz is connected", () => {
    mocks.state = {
      ...initialState,
      config: { postiz: { configured: true } } as unknown as ConfigStatus,
    };
    render();
    expect(rowButton("Plan next week's posts")?.disabled).toBe(false);
    expect(text()).not.toContain("Needs Postiz connected first");
  });

  it("exploring on your own finishes with nothing started", () => {
    render();
    click([...host.querySelectorAll("button")].find((one) => one.textContent?.trim() === "I'll explore on my own") ?? null);
    expect(mocks.onDone).toHaveBeenCalledExactlyOnceWith(null);
    expect(mocks.startTemplate).not.toHaveBeenCalled();
  });
});
