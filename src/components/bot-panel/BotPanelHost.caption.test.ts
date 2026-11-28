import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Bot } from "@/state/store";

vi.mock("@/lib/interface-mode", () => ({ useAdvancedMode: () => true, setAdvancedMode: () => {} }));
vi.mock("@/lib/use-owner-or-admin", () => ({ useOwnerOrAdmin: () => false }));
vi.mock("../bot-settings/useSlackManagement", () => ({ useSlackManagementUrl: () => null }));
vi.mock("../bot-settings/useBotSettingsDerived", () => ({ useBotSettingsDerived: () => ({ patch: vi.fn(), botRoutines: [], canCoordinate: false, activeState: "idle" }) }));
vi.mock("@/state/store", async (importOriginal) => {
  const store = await importOriginal<typeof import("@/state/store")>();
  return { ...store, useStore: () => ({ state: store.initialState, dispatch: vi.fn(), flushBotPatches: vi.fn() }) };
});
import { BotPanelHost } from "./BotPanelHost";
import { DesktopCapabilitiesProvider } from "../DesktopCapabilities";

const bot = {
  id: "bot-1", name: "Maily", threadId: "bot-1-main", title: "", description: "", soul: "", notifications: true,
  color: "green", unread: false, messages: [], modelSelection: { instanceId: "claude", model: "claude-opus-5-5" },
} as never as Bot;
// The provider reads window.ogb.platform on render, so each case sees its stub.
const headerTag = () => {
  const html = renderToStaticMarkup(createElement(DesktopCapabilitiesProvider, null, createElement(BotPanelHost, { bot })));
  return html.match(/<div[^>]*h-\[50px\][^>]*>/)?.[0] ?? "";
};
const header = () => headerTag().match(/class="([^"]*)"/)?.[1] ?? "";

afterEach(() => vi.unstubAllGlobals());

describe("bot panel caption inset", () => {
  // The window frame's top bar holds the caption buttons and the traffic lights, above the app's card.
  it.each(["win32", "darwin"] as const)("keeps the header flush on %s: the frame's top bar holds the window's buttons", (platform) => {
    vi.stubGlobal("window", { ogb: { platform } });
    const classes = header();
    expect(classes).toContain("pt-[13px]");
    expect(classes).not.toContain("pt-[28px]");
  });

  it.each([["darwin", true], ["win32", true], ["linux", false]] as const)(
    "makes the header a window drag region on %s: %s",
    (platform, drags) => {
      vi.stubGlobal("window", { ogb: { platform } });
      const tag = headerTag();
      expect(tag.includes("data-window-drag")).toBe(drags);
      expect(tag.includes("-webkit-app-region:drag")).toBe(drags);
    },
  );
});
