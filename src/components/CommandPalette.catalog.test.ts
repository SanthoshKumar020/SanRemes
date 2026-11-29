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
  id: "catalog-bot", threadId: "catalog-thread", name: "Shelby", title: "", description: "",
  color: "blue", notifications: false, unread: false, busy: false, section: "",
  modelSelection: { instanceId: "claude", model: "fake" },
  messages: [{
    id: "m1", role: "bot", kind: "text", text: "", at: 1000,
    dataResult: { botId: "catalog-bot", cardId: "card-1", title: "Quarterly revenue", kind: "table", sql: "SELECT region FROM orders" },
  }],
} as unknown as Bot;
const room = { id: "catalog-room", name: "Design review", memberIds: [bot.id] } as unknown as Group;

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

function rowWith(text: string) {
  return [...host.querySelectorAll("button")].find((candidate) => candidate.textContent?.includes(text))!;
}

describe("CommandPalette search as navigation", () => {
  it("jumps to a ready-made bot in the Templates library", () => {
    const input = open();
    type(input, "data engineer");
    expect(host.textContent).toContain("Ready-made bots");
    expect(host.textContent).toContain("Data Engineer");
    const seen: (string | null)[] = [];
    const listener = (event: Event) => seen.push((event as CustomEvent<{ readyBotId?: string | null }>).detail?.readyBotId ?? null);
    window.addEventListener("sanremes:open-team-library", listener);
    try {
      flushSync(() => rowWith("Data Engineer").click());
    } finally {
      window.removeEventListener("sanremes:open-team-library", listener);
    }
    expect(seen).toEqual(["agency-data-engineer"]);
  });

  it("jumps to a setting's page", () => {
    const input = open();
    type(input, "api keys");
    expect(host.textContent).toContain("Settings");
    expect(host.textContent).toContain("Other services");
    flushSync(() => rowWith("Other services").click());
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "toggleAppSettings", open: true, section: "ai-models" });
  });

  it("jumps to a result on the shelf", () => {
    const input = open();
    type(input, "revenue");
    expect(host.textContent).toContain("Results");
    expect(host.textContent).toContain("Quarterly revenue");
    flushSync(() => rowWith("Quarterly revenue").click());
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "openDataResult", botId: "catalog-bot", cardId: "card-1" });
  });
});
