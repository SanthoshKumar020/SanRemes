// @vitest-environment happy-dom
// The Safety center in Privacy & data: the selected bot's approval mode and allowlist, and the audit log for admins.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import { forgetSharedSession } from "@/lib/session-reuse";
import { initialState, StoreContext } from "@/state/store";
import { SettingsLook } from "../../SettingsPrimitives";
import { fullContext } from "../settings-index";
import { SettingsShellContext, type SettingsShell } from "../settings-shell";
import { SafetySection } from "./DataPages";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let dispatch: ReturnType<typeof vi.fn>;
let requests: string[];

const BOTS = [{ id: "b1", name: "Scout", color: "green", approvalMode: "ask", threadId: "t1", messages: [] }];

beforeEach(() => {
  setLocale("en");
  forgetSharedSession();
  requests = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const path = new URL(String(input), "http://127.0.0.1").pathname;
    requests.push(path);
    if (path === "/api/auth/session") return Response.json({ kind: "loopback", trust: "owner" });
    if (path.startsWith("/api/admin-activity")) return Response.json({ entries: [], total: 0, retentionDays: 180 });
    if (path === "/api/bots/b1/command-allowlist") return Response.json({ rules: [], context: { providerInstanceId: "p1", cwd: null }, supported: true });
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
const wait = async (ms: number) => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); }); await settle(); };
const $ = <T extends Element = HTMLElement>(selector: string) => document.body.querySelector<T & HTMLElement>(selector);
const click = async (element: HTMLElement | null) => { await act(async () => { element!.click(); }); await settle(); };

async function render(over: Partial<SettingsShell["ctx"]> = {}, bots: unknown[] = BOTS, selectedId: string | null = "b1") {
  const shell: SettingsShell = {
    ctx: fullContext({ power: true, ...over }),
    place: { name: "This computer", kind: "computer", color: null, named: false },
    page: "privacy-data", anchor: null, go: vi.fn(), narrow: false, setSub: vi.fn(), setHeaderAction: vi.fn(),
  };
  const state = { ...initialState, bots: bots as never, selectedId };
  dispatch = vi.fn();
  act(() => root.render(createElement(StoreContext.Provider, { value: { state, dispatch } as never },
    createElement(SettingsShellContext.Provider, { value: shell },
      createElement(SettingsLook.Provider, { value: true }, createElement(SafetySection, { listed: true }))))));
  await settle();
}

describe("the Safety center", () => {
  it("shows the selected bot's approval mode and opens its panel from the row", async () => {
    await render();
    const group = $("[data-settings-block=safety]")!;
    expect(group.textContent).toContain("Safety center");
    expect(group.textContent).toContain("Approval modes and allowlists are per bot, and live in each bot's panel.");
    const row = [...group.querySelectorAll("button")].find((button) => button.textContent?.includes("Approval mode"))!;
    expect(row.textContent).toContain("How Scout asks before it acts");
    expect(row.textContent).toContain("Ask");
    await click(row);
    expect(dispatch).toHaveBeenCalledWith({ type: "toggleSettings", open: true, section: "permissions", botId: "b1" });
  });

  it("opens the selected bot's command allowlist from its row, over Settings", async () => {
    await render();
    await wait(300);
    const row = [...$("[data-settings-block=safety]")!.querySelectorAll("button")].find((button) => button.textContent?.includes("Destructive-command allowlist"));
    expect(row, "the allowlist row is a link for an owner").not.toBeUndefined();
    await click(row!);
    await wait(300);
    const dialog = $("[role=dialog]")!;
    expect(dialog.textContent).toContain("Command allowlist");
    expect(dialog.textContent).toContain("Saved commands for Scout");
    expect(requests).toContain("/api/bots/b1/command-allowlist");
  });

  it("says to select a bot when none is selected, with no link anywhere", async () => {
    await render({}, BOTS, null);
    const group = $("[data-settings-block=safety]")!;
    expect(group.textContent).toContain("Select a bot to see its approval mode and allowlist.");
    expect(group.querySelector("button")).toBeNull();
  });

  it("shows the audit log for an admin, and none of it for anyone else", async () => {
    await render();
    await wait(300);
    expect($("[data-settings-block=activity]")?.textContent).toContain("Activity");
    expect(requests.some((request) => request.startsWith("/api/admin-activity"))).toBe(true);
    act(() => root.unmount());
    root = createRoot(host);
    await render({ admin: false });
    await wait(300);
    expect($("[data-settings-block=activity]")).toBeNull();
  });
});
