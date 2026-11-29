// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Bot } from "@/state/store";

const fixture = vi.hoisted(() => ({ dispatch: vi.fn() }));
vi.mock("@/state/store", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/state/store")>();
  return { ...original, useStore: () => ({ state: { ...original.initialState, config: {} }, dispatch: vi.fn() }) };
});
const bots = [
  { id: "scout", name: "Scout", threadId: "t1", memoryEnabled: true },
  { id: "chief", name: "Chief", threadId: "t2", memoryEnabled: true },
] as unknown as Bot[];
vi.mock("@/state/store-select", () => ({
  useStoreDispatch: () => fixture.dispatch,
  useStoreSelector: (selector: (state: { bots: Bot[]; config: Record<string, unknown> }) => unknown) => selector({ bots, config: {} }),
}));

const { MemoryBrowserPage } = await import("./MemoryBrowserPage");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const files: Record<string, string> = {
  "scout/MEMORY.md": "- Prefers short replies.\n- Allergic to peanuts.\n",
  "scout/memory/travel.md": "# Travel\n- Wants a window seat.\n",
  "chief/MEMORY.md": "- Reviews every Friday.\n",
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

let host: HTMLDivElement;
let root: Root;
const flush = async () => { await act(async () => { await new Promise((done) => setTimeout(done, 0)); }); };
const rows = () => [...host.querySelectorAll("[data-memory-entry]")].map((row) =>
  [...row.querySelectorAll("p, button")].map((node) => node.textContent?.replace(/\s+/g, " ").trim()).join(" "));
const type = async (value: string) => {
  const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await flush();
};
const click = async (button: HTMLElement | undefined | null) => { expect(button).toBeTruthy(); await act(async () => { button!.click(); }); await flush(); };

beforeEach(() => {
  fixture.dispatch.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const url = new URL(input, "http://x");
    const botId = url.pathname.split("/")[3];
    if (url.pathname.endsWith("/memory")) {
      return reply(200, { topics: botId === "scout" ? [{ path: "memory/travel.md", name: "travel.md", bytes: 30, modifiedAt: 1 }] : [], logs: [] });
    }
    const path = url.searchParams.get("path") ?? "MEMORY.md";
    const text = files[`${botId}/${path}`] ?? "";
    return reply(200, { path, text, hash: `h${text.length}`, exists: text.length > 0 });
  }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it("lists every bot's notes with their source, searches them and opens one", async () => {
  await act(async () => root.render(createElement(MemoryBrowserPage)));
  await flush();
  await flush();
  expect(rows()).toEqual([
    expect.stringContaining("Reviews every Friday. Chief · MEMORY.md"),
    expect.stringContaining("Prefers short replies. Scout · MEMORY.md"),
    expect.stringContaining("Allergic to peanuts. Scout · MEMORY.md"),
    expect.stringContaining("Wants a window seat. Scout · travel"),
  ]);
  expect(host.textContent).toContain("All (4)");

  await type("window seat");
  expect(rows()).toEqual([expect.stringContaining("Wants a window seat. Scout · travel")]);

  await type("");
  await click([...host.querySelectorAll("button")].find((button) => button.textContent === "Scout (3)"));
  expect(rows()).toHaveLength(3);
  expect(rows().every((row) => row?.includes("Scout"))).toBe(true);

  await click(host.querySelector('[data-memory-entry="scout:MEMORY.md"] button'));
  expect(fixture.dispatch).toHaveBeenCalledWith({ type: "toggleSettings", open: true, section: "memory", botId: "scout" });
});

it("says so when nothing matches", async () => {
  await act(async () => root.render(createElement(MemoryBrowserPage)));
  await flush();
  await flush();
  await type("nothing remembered like this");
  expect(host.textContent).toContain("Nothing matches that search");
  expect(rows()).toHaveLength(0);
});
