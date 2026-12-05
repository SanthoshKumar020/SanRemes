// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "@/lib/i18n";
import type { MemoryWikiFact } from "@/lib/memory-wiki";

const facts: MemoryWikiFact[] = [
  { id: "a", subject: "city", predicate: "is", value: "Vaniyambadi", source: "turn:1", capturedAt: Date.parse("2026-12-01T10:00:00Z") },
  { id: "b", subject: "preferences", predicate: "prefers", value: "morning standups", source: "turn:2", capturedAt: Date.parse("2026-12-02T09:00:00Z") },
];

const apiMock = vi.fn(async (..._args: unknown[]) => ({ facts }));

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return { ...actual, api: (...args: Parameters<typeof actual.api>) => apiMock(...args) };
});

const { HermesMemoryWiki } = await import("./HermesMemoryWiki");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";

beforeEach(() => {
  setLocale("en");
  apiMock.mockClear();
  apiMock.mockImplementation(async () => ({ facts }));
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const draw = async () => {
  await act(async () => {
    root.render(createElement(HermesMemoryWiki));
  });
};

describe("HermesMemoryWiki", () => {
  it("shows subject pages and the daily log", async () => {
    await draw();
    expect(text()).toContain("Memory wiki");
    expect(text()).toContain("morning standups");
    expect(text()).toContain("2026-12-02");
    expect(apiMock).toHaveBeenCalledWith("/api/nyx/facts");
  });

  it("shows an honest empty state when there is nothing to show", async () => {
    apiMock.mockImplementation(async () => ({ facts: [] }));
    await draw();
    expect(text()).toContain("No memory saved yet");
  });

  it("shows the load error instead of an empty wiki", async () => {
    apiMock.mockImplementation(async () => {
      throw new Error("network down");
    });
    await draw();
    expect(text()).toContain("Could not load the memory wiki: network down");
  });

  it("filters to nothing and says so on a search with no match", async () => {
    await draw();
    const input = host.querySelector("input") as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
      setter.call(input, "zebra");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(text()).toContain("Nothing in memory matches that search.");
  });
});
