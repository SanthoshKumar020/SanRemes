// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import type { Bot, Message } from "@/state/store";
import type { AutoPick } from "./AutoPickNote";

const fixture = vi.hoisted(() => ({ openBot: vi.fn() }));
vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return { ...actual, openBot: (...args: unknown[]) => fixture.openBot(...args) };
});

const { AutoPickNote } = await import("./AutoPickNote");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((node) => node.textContent?.trim() === label) ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};
const bot = (over: Partial<Bot> & { id: string }): Bot => ({
  name: "Data Engineer", threadId: "t1", messages: [], tasks: [], hidden: false, ...over,
} as unknown as Bot);
const dispatch = vi.fn();

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  fixture.openBot.mockReset();
  dispatch.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  const { act } = await import("react");
  await act(async () => root.unmount());
  host.remove();
});

function render(pick: AutoPick, bots: readonly Bot[] = [], messages: readonly Message[] = [], messageId = "reply-1") {
  flushSync(() => root.render(createElement(AutoPickNote, { pick, bots, dispatch, messageId, messages })));
}

const thread = (over: Partial<Message> & { id: string }): Message => ({
  role: "user", kind: "text", text: "tidy the sales table", at: 1, ...over,
} as unknown as Message);

describe("AutoPickNote", () => {
  it("shows why the bot was picked and switches to it in one click", () => {
    const picked = bot({ id: "bot-1" });
    render({ name: "Data Engineer", reasons: ["matched the CSV file"], botId: "bot-1" }, [picked],
      [thread({ id: "ask-1" }), thread({ id: "reply-1", role: "bot", text: "Picked Data Engineer" })], "reply-1");
    expect(text()).toContain("Picked Data Engineer — matched the CSV file");
    click(button("Switch to Data Engineer"));
    expect(fixture.openBot).toHaveBeenCalledWith(dispatch, picked, expect.any(Boolean));
    expect(dispatch).toHaveBeenCalledWith({ type: "send", botId: "bot-1", text: "tidy the sales table" });
  });

  it("re-runs the ask once even when the switch is clicked twice", () => {
    const picked = bot({ id: "bot-1" });
    render({ name: "Data Engineer", reasons: ["matched the CSV file"], botId: "bot-1" }, [picked],
      [thread({ id: "ask-1" }), thread({ id: "reply-1", role: "bot", text: "Picked Data Engineer" })], "reply-1");
    const switchButton = button("Switch to Data Engineer");
    click(switchButton);
    click(switchButton);
    expect(dispatch.mock.calls.filter((call) => call[0].type === "send")).toHaveLength(1);
  });

  it("switches without a re-run when no user message came before the reply", () => {
    const picked = bot({ id: "bot-1" });
    render({ name: "Data Engineer", reasons: ["matched the CSV file"], botId: "bot-1" }, [picked],
      [thread({ id: "reply-1", role: "bot", text: "Picked Data Engineer" })], "reply-1");
    click(button("Switch to Data Engineer"));
    expect(fixture.openBot).toHaveBeenCalledWith(dispatch, picked, expect.any(Boolean));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("opens the Templates library on the ready-made bot when it does not exist yet", () => {
    const seen: Array<string | null> = [];
    const listener = (event: Event) => seen.push((event as CustomEvent<{ readyBotId?: string | null }>).detail?.readyBotId ?? null);
    window.addEventListener("sanremes:open-team-library", listener);
    try {
      render({ name: "Data Engineer", reasons: ["matched the CSV file"], templateId: "agency-data-engineer" });
      expect(text()).toContain("Picked Data Engineer — matched the CSV file");
      click(button("Create Data Engineer"));
      expect(seen).toEqual(["agency-data-engineer"]);
    } finally {
      window.removeEventListener("sanremes:open-team-library", listener);
    }
  });

  it("shows the reason with no switch when the pick names nothing the app can open", () => {
    render({ name: "Data Engineer", reasons: ["matched the CSV file"], templateId: "no-such-template" });
    expect(text()).toContain("Picked Data Engineer — matched the CSV file");
    expect(host.querySelector("button")).toBeNull();
    expect(fixture.openBot).not.toHaveBeenCalled();
  });
});
