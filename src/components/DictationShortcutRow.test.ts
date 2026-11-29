// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DictationShortcutState } from "../../electron/dictate-keys.mjs";
import { setLocale } from "@/lib/i18n";
import { DictationShortcutRow, dictationShortcutKeywords } from "./DictationShortcutRow";

const KEYS: DictationShortcutState["keys"] = [
  { id: "ctrl-alt-d", label: "⌃⌥D" },
  { id: "ctrl-shift-d", label: "⌃⇧D" },
  { id: "alt-shift-d", label: "⌥⇧D" },
];
const base: DictationShortcutState = { available: true, enabled: true, key: "ctrl-alt-d", keys: KEYS, taken: false };
let current: DictationShortcutState;
let bridge: { state: ReturnType<typeof vi.fn>; set: ReturnType<typeof vi.fn> };
let host: HTMLDivElement;
let root: Root;

const settle = async () => { for (let i = 0; i < 3; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };
const show = async () => { await act(async () => { root.render(createElement(DictationShortcutRow)); }); await settle(); };
const toggle = () => host.querySelector<HTMLButtonElement>('button[aria-label="Dictate into the chat composer from any app"]')!;
const click = async (element: HTMLElement) => { await act(async () => { element.click(); }); await settle(); };

beforeEach(() => {
  setLocale("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  current = { ...base };
  bridge = {
    state: vi.fn(async () => current),
    set: vi.fn(async (change: Partial<DictationShortcutState>) => (current = { ...current, ...change })),
  };
  (window as unknown as { ogb: unknown }).ogb = { dictationShortcut: bridge };
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
  delete (window as unknown as { ogb?: unknown }).ogb;
  vi.unstubAllGlobals();
});

describe("DictationShortcutRow", () => {
  it("is not shown without the bridge or where the shortcut is unavailable", async () => {
    (window as unknown as { ogb: unknown }).ogb = {};
    await show();
    expect(host.textContent).toBe("");
    await act(async () => { root.unmount(); });
    root = createRoot(host);
    (window as unknown as { ogb: unknown }).ogb = { dictationShortcut: bridge };
    current = { ...base, available: false };
    await show();
    expect(host.textContent).toBe("");
  });

  it("shows the switch on with the key in its subtitle, and turns it off", async () => {
    await show();
    expect(host.textContent).toContain("Dictate into the chat composer from any app");
    expect(host.textContent).toContain("Press ⌃⌥D to start dictation");
    await click(toggle());
    expect(bridge.set).toHaveBeenCalledWith({ enabled: false });
    expect(toggle().getAttribute("aria-checked")).toBe("false");
    expect(host.querySelector("select")).toBeNull();
  });

  it("changes the key and says so", async () => {
    await show();
    const select = host.querySelector<HTMLSelectElement>("select")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "ctrl-shift-d");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await settle();
    expect(bridge.set).toHaveBeenCalledWith({ key: "ctrl-shift-d" });
    expect(host.textContent).toContain("Press ⌃⇧D to start dictation");
  });

  it("says when another app holds the key", async () => {
    current = { ...base, taken: true };
    await show();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("⌃⌥D is used by another app. Pick another shortcut.");
  });

  it("is found by search only where the row can show: this desktop app's own page", () => {
    expect(dictationShortcutKeywords({ dictationShortcut: bridge } as unknown as Window["ogb"])).toContain("dictation");
    expect(dictationShortcutKeywords({} as unknown as Window["ogb"])).toEqual([]);
    delete (window as unknown as { ogb?: unknown }).ogb;
    expect(dictationShortcutKeywords(undefined)).toEqual([]);
  });
});
