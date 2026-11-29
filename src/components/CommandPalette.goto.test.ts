// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bot, Group } from "@/state/store";

const fixture = vi.hoisted(() => ({ dispatch: vi.fn() }));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return {
    ...original,
    api: vi.fn(async () => ({ hits: [] })),
    useStore: () => ({ state: { ...original.initialState, bots: [bot], groups: [room] }, dispatch: fixture.dispatch }),
  };
});

import { CommandPalette, openCommandPalette } from "./CommandPalette";

const bot: Bot = {
  id: "goto-bot", threadId: "goto-thread", name: "Shelby", title: "", description: "",
  color: "blue", notifications: false, unread: false, busy: false, messages: [], section: "",
  modelSelection: { instanceId: "claude", model: "fake" },
};
const room = { id: "goto-room", name: "Design review", memberIds: [bot.id] } as unknown as Group;

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

function open() {
  flushSync(() => root.render(createElement(CommandPalette)));
  flushSync(() => openCommandPalette());
  return document.querySelector<HTMLInputElement>('[role="dialog"] input')!;
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  flushSync(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function key(input: HTMLInputElement, keyName: string) {
  flushSync(() => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: keyName, bubbles: true, cancelable: true }));
  });
}

describe("CommandPalette go to", () => {
  it("shows the everyday places with no query", () => {
    open();
    expect(host.textContent).toContain("Go to");
    expect(host.textContent).toContain("Home");
    expect(host.textContent).toContain("Daily brief");
    expect(host.textContent).toContain("Routines");
    expect(host.textContent).toContain("Saved workflows");
  });

  it("finds spending by cost and opens its settings page from the keyboard", () => {
    const input = open();
    type(input, "cost");
    expect(host.textContent).toContain("Spending and cost");
    key(input, "Enter");
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "toggleAppSettings", open: true, section: "ai-models" });
  });

  it("finds saved workflows and opens Settings → Computers from the keyboard", () => {
    const input = open();
    type(input, "workflows");
    expect(host.textContent).toContain("Saved workflows");
    key(input, "Enter");
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "toggleAppSettings", open: true, section: "computers" });
  });

  it("moves through go-to rows with the arrow keys", () => {
    const input = open();
    type(input, "routines");
    expect(host.textContent).toContain("Routines");
    key(input, "ArrowDown");
    key(input, "Enter");
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "showRoutines", view: "list" });
  });
});
