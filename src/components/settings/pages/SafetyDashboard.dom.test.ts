// @vitest-environment happy-dom
// The Safety center's dashboard: every bot's approval mode, sends, app access, saved commands and daily limit.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { forgetSharedSession } from "@/lib/session-reuse";
import { initialState, StoreContext } from "@/state/store";
import { SettingsLook } from "../../SettingsPrimitives";
import { SafetyDashboard } from "./SafetyDashboard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let dispatch: ReturnType<typeof vi.fn>;

const BOTS = [
  { id: "b1", name: "Scout", color: "green", approvalMode: "ask", outbound: { policy: "allow" },
    connectorScopes: { apps: { gmail: "write" } }, alwaysAllow: ["key-1"], threadId: "t1", messages: [] },
  { id: "b2", name: "Archivist", color: "blue", approvalMode: "full", composio: false, threadId: "t2", messages: [] },
  { id: "b3", name: "Hidden", color: "red", approvalMode: "ask", hidden: true, threadId: "t3", messages: [] },
];

beforeEach(() => {
  setLocale("en");
  forgetSharedSession();
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const path = new URL(String(input), "http://127.0.0.1").pathname;
    if (path === "/api/auth/session") return Response.json({ kind: "loopback", trust: "owner" });
    if (path === "/api/bots/command-allowlist/counts") return Response.json({ counts: { b1: 2 } });
    if (path === "/api/usage/caps") return Response.json({
      stops: "unattended", savedStops: "unattended", server: {}, bots: { b1: { dailyUsd: 5 } }, env: { stops: false, server: [] },
      caps: [
        { id: "bot:b1:day:usd", scope: "bot", botId: "b1", period: "day", unit: "usd", limit: 5, used: 1.2, percent: 24, warn: false, reached: false, resetsAt: 0 },
        { id: "bot:b2:day:usd", scope: "bot", botId: "b2", period: "day", unit: "usd", limit: 2, used: 2, percent: 100, warn: true, reached: true, resetsAt: 0 },
      ],
    });
    return Response.json({ error: "no route" }, { status: 404 });
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const settle = async () => { for (let i = 0; i < 12; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };
const $ = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T & HTMLElement>(selector);
const click = async (element: HTMLElement | null) => { await act(async () => { element!.click(); }); await settle(); };

async function render(bots: unknown[] = BOTS) {
  const state = { ...initialState, bots: bots as never, selectedId: "b1" };
  dispatch = vi.fn();
  act(() => root.render(createElement(StoreContext.Provider, { value: { state, dispatch } as never },
    createElement(SettingsLook.Provider, { value: true }, createElement(SafetyDashboard)))));
  await settle();
}

describe("the Safety dashboard", () => {
  it("lists every visible bot with its permissions, saved commands and daily limit", async () => {
    await render();
    const group = $("[data-settings-block=safety-dashboard]")!;
    expect(group.textContent).toContain("What each bot may do");
    const scout = [...group.querySelectorAll("button")].find((button) => button.textContent?.includes("Scout"))!;
    expect(scout.textContent).toContain("Ask");
    expect(scout.textContent).toContain("Sends without asking · 1 app · 2 saved commands · 1 standing approval · Today: $1.20 of $5.00");
    const archivist = [...group.querySelectorAll("button")].find((button) => button.textContent?.includes("Archivist"))!;
    expect(archivist.textContent).toContain("Full");
    expect(archivist.textContent).toContain("Sends without asking · No apps · 0 saved commands · Daily limit reached");
    expect(group.textContent).not.toContain("Hidden");
  });

  it("opens the bot's permissions panel from its row", async () => {
    await render();
    const row = [...document.body.querySelectorAll("button")].find((button) => button.textContent?.includes("Scout"))!;
    await click(row);
    expect(dispatch).toHaveBeenCalledWith({ type: "toggleSettings", open: true, section: "permissions", botId: "b1" });
  });

  it("says so when there are no bots", async () => {
    await render([]);
    expect($("[data-settings-block=safety-dashboard]")!.textContent).toContain("No bots yet.");
  });
});
