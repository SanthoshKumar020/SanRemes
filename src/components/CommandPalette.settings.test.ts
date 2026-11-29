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
  id: "settings-bot", threadId: "settings-thread", name: "Shelby", title: "", description: "",
  color: "blue", notifications: false, unread: false, busy: false, messages: [], section: "",
  modelSelection: { instanceId: "claude", model: "fake" },
};
const room = { id: "settings-room", name: "Design review", memberIds: [bot.id] } as unknown as Group;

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

describe("CommandPalette settings navigation", () => {
  it("finds a settings page by what it is about and opens it from the keyboard", () => {
    const input = open();
    type(input, "appearance");
    expect(host.textContent).toContain("Settings");
    expect(host.textContent).toContain("Appearance");
    key(input, "Enter");
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "toggleAppSettings", open: true, section: "appearance" });
  });

  it("finds a settings page by a synonym, not just its name", () => {
    const input = open();
    type(input, "dark mode");
    expect(host.textContent).toContain("Appearance");
  });

  it("keeps the theme command ahead of a settings page when both match", () => {
    const input = open();
    type(input, "dark");
    expect(host.textContent).toContain("Toggle light/dark");
    expect(host.textContent).toContain("Appearance");
    key(input, "Enter");
    expect(fixture.dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "toggleAppSettings" }),
    );
  });

  it("keeps settings out of the calm list with no query", () => {
    open();
    expect(host.textContent).not.toContain("Settings");
  });

  it("shows the keyboard hints at the foot of the palette", () => {
    open();
    expect(host.textContent).toContain("↑↓ to move");
    expect(host.textContent).toContain("Enter to open");
    expect(host.textContent).toContain("Esc to close");
  });
});

describe("CommandPalette chats destination", () => {
  it("finds Chats and opens it from the keyboard", () => {
    const input = open();
    type(input, "chats");
    expect(host.textContent).toContain("Chats");
    key(input, "Enter");
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "showChat" });
  });
});
