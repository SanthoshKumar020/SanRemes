// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { getDraft, setDraft } from "@/lib/drafts";
import type { Action, Bot } from "@/state/store";

let dispatched: Action[] = [];

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ dispatch: (action: Action) => { dispatched.push(action); } }),
  };
});
vi.mock("@/lib/interface-mode", () => ({ usePowerMode: () => false }));

const { EmptyChat } = await import("./ChatEmptyState");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const makeBot = (over: Record<string, unknown> = {}): Bot => ({
  id: "bot-1", threadId: "thread-1", name: "Ada", title: "", description: "",
  hidden: false, messages: [], tasks: [], activity: undefined, yourAccess: "edit",
  modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
  ...over,
}) as unknown as Bot;

let host: HTMLDivElement;
let root: Root;
const draft = () => getDraft(localStorage, "bot:bot-1:thread-1");
const chip = (label: string) =>
  [...host.querySelectorAll("button")].find((one) => one.textContent?.trim() === label) ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  setDraft(localStorage, "bot:bot-1:thread-1", "");
  dispatched = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
});

function render(bot: Bot = makeBot()) {
  flushSync(() => root.render(createElement(EmptyChat, { bot })));
}

describe("EmptyChat starter chips", () => {
  it("offers three starters that fill the composer and send nothing", () => {
    render();
    for (const label of ["Understand this project", "Build a feature", "Fix a bug"]) {
      const button = chip(label);
      expect(button).not.toBeNull();
      expect(button?.className).toContain("ui-pill");
      expect(button?.getAttribute("aria-label")).toBe(label);
    }
    click(chip("Build a feature"));
    expect(draft()).toBe("Build a feature");
    expect(dispatched).toEqual([]);
  });

  it("each chip fills its own prompt, and a second tap does not stack it", () => {
    render();
    click(chip("Understand this project"));
    expect(draft()).toBe("Understand this project");
    click(chip("Understand this project"));
    expect(draft()).toBe("Understand this project");
    click(chip("Fix a bug"));
    expect(draft()).toBe("Fix a bug\n\nUnderstand this project");
    expect(dispatched).toEqual([]);
  });

  it("keeps the one-line empty state and its single write action", () => {
    render();
    expect(host.textContent).toContain("Send a message to start the conversation.");
    expect(chip("Write a message")).not.toBeNull();
  });
});
