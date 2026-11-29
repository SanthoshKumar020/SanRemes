// @vitest-environment happy-dom
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { Bot } from "@/state/store";

const { PanelHero } = await import("./PanelHero");

vi.mock("@/components/Avatar", () => ({
  BotAvatar: ({ bot }: { bot: Bot }) => createElement("span", { "data-avatar-for": bot.id }),
}));

const bot = {
  id: "bot-1", name: "Ada", title: "Data engineer", color: "blue", chiefOfStaff: false,
} as unknown as Bot;

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  setLocale("en");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

function renderHero(props?: Partial<Parameters<typeof PanelHero>[0]>) {
  flushSync(() => root.render(createElement(PanelHero, {
    bot, activeState: "happy", patch: vi.fn(), editorOpen: false, onToggleEditor: vi.fn(), ...props,
  })));
}

describe("PanelHero scope", () => {
  it("says the panel is for this bot only", () => {
    renderHero();
    expect(host.querySelector("[data-panel-scope]")?.textContent).toBe("For Ada only");
  });

  it("labels the avatar with the bot's name", () => {
    renderHero();
    expect(host.querySelector("[data-avatar-for='bot-1']")).not.toBeNull();
  });
});
