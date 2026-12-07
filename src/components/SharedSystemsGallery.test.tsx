// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SystemRecord } from "@/lib/systems";

const copyTextMock = vi.fn(async (_text: string) => "copied" as const);
const downloadMock = vi.fn();
const createSystemMock = vi.fn(async (input: { name: string }) => ({ ...input, id: "system-imported", version: 1 }));
let systemsData: { systems: SystemRecord[]; loading: boolean; error: boolean } = { systems: [], loading: false, error: false };

vi.mock("@/lib/copy-text", () => ({ copyText: (text: string) => copyTextMock(text) }));
vi.mock("@/lib/code-block", () => ({ downloadSnippetFile: (filename: string, code: string) => downloadMock(filename, code) }));
vi.mock("@/lib/systems", () => ({
  createSystem: (input: { name: string }) => createSystemMock(input),
  useSystems: () => ({ ...systemsData, botDefaults: {}, threadAttachments: {}, refresh: async () => systemsData }),
}));

const { SharedSystemsGallery } = await import("./SharedSystemsGallery");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SYSTEM = (id: string, name: string, builtin: boolean): SystemRecord => ({
  id, name, description: "Does a job.", objective: "", instructions: "", contextSources: [],
  outputFormat: { kind: "text" }, allowedTools: [], builtin, version: 2, createdAt: 0, updatedAt: 0,
}) as SystemRecord;

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  act(() => { (el as HTMLElement).click(); });
};
const buttonIn = (name: string, label: string) =>
  [...host.querySelectorAll("button")].find((one) => one.textContent?.includes(label)
    && one.closest("li")?.textContent?.includes(name)) ?? null;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  systemsData = { systems: [SYSTEM("system-a", "Alpha", true), SYSTEM("system-b", "Beta", false)], loading: false, error: false };
  copyTextMock.mockClear();
  downloadMock.mockClear();
  createSystemMock.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("SharedSystemsGallery", () => {
  it("lists built-in and own Systems with a copyable try-link and a file export", async () => {
    await act(async () => { root.render(createElement(SharedSystemsGallery)); });
    expect(text()).toContain("Alpha");
    expect(text()).toContain("Beta");
    expect(text()).toContain("Version 2");
    await act(async () => { click(buttonIn("Alpha", "Copy try-link")); });
    expect(copyTextMock).toHaveBeenCalledOnce();
    expect(String(copyTextMock.mock.calls[0]?.[0])).toContain("#try-system=system-a");
    expect(text()).toContain("Link copied");
    click(buttonIn("Beta", "Export file"));
    expect(downloadMock).toHaveBeenCalledOnce();
    expect(String(downloadMock.mock.calls[0]?.[0])).toBe("beta.sanremes-system.json");
    expect(String(downloadMock.mock.calls[0]?.[1])).toContain("\"name\": \"Beta\"");
  });

  it("imports a System file as a fresh copy", async () => {
    await act(async () => { root.render(createElement(SharedSystemsGallery)); });
    const input = host.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify({ name: "Imported", instructions: "Do it." })], "imported.sanremes-system.json", { type: "application/json" });
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "files")!.set!.call(input, [file]);
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(createSystemMock).toHaveBeenCalledOnce();
    expect(text()).toContain("Imported Imported.");
  });

  it("says so when a file is not a System", async () => {
    await act(async () => { root.render(createElement(SharedSystemsGallery)); });
    const input = host.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["not a system"], "bad.json", { type: "application/json" });
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "files")!.set!.call(input, [file]);
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(createSystemMock).not.toHaveBeenCalled();
    expect(text()).toContain("That file is not a System");
  });
});
