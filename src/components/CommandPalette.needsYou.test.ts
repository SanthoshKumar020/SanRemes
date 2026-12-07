// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bot, Group } from "@/state/store";
import type { InboxView } from "../../shared/inbox";

let inboxView: InboxView | null = null;

const fixture = vi.hoisted(() => ({ dispatch: vi.fn() }));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return {
    ...original,
    api: vi.fn(async () => ({ hits: [] })),
    useStore: () => ({ state: { ...original.initialState, bots: [bot], groups: [room] }, dispatch: fixture.dispatch }),
  };
});
vi.mock("@/state/inbox", () => ({ useInboxView: () => inboxView }));

import { CommandPalette, openCommandPalette } from "./CommandPalette";

const bot: Bot = {
  id: "needs-bot", threadId: "needs-thread", name: "Shelby", title: "", description: "",
  color: "blue", notifications: false, unread: false, busy: false, messages: [], section: "",
  modelSelection: { instanceId: "claude", model: "fake" },
};
const room = { id: "needs-room", name: "Design review", memberIds: [bot.id] } as unknown as Group;

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  inboxView = null;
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
}

describe("CommandPalette needs you first", () => {
  it("puts Needs you first in Go to while an unread ask waits", () => {
    inboxView = {
      botId: "needs-bot", threadId: "needs-thread",
      rows: [{ id: "row-1", kind: "approval", tab: "needs-you", from: {}, text: "Send the email?", at: 1, unread: true }],
    } as unknown as InboxView;
    open();
    const goTo = host.textContent ?? "";
    expect(goTo).toContain("Needs you");
    expect(goTo.indexOf("Needs you")).toBeLessThan(goTo.indexOf("Home"));
    expect(goTo.indexOf("Needs you")).toBeLessThan(goTo.indexOf("Daily brief"));
  });

  it("leaves Needs you out of the calm places when nothing waits", () => {
    open();
    expect(host.textContent).toContain("Home");
    expect(host.textContent).not.toContain("Needs you");
  });

  it("a read ask does not pull Needs you to the front", () => {
    inboxView = {
      botId: "needs-bot", threadId: "needs-thread",
      rows: [{ id: "row-1", kind: "approval", tab: "needs-you", from: {}, text: "Send the email?", at: 1, unread: false }],
    } as unknown as InboxView;
    open();
    expect(host.textContent).not.toContain("Needs you");
  });
});
