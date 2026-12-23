// @vitest-environment happy-dom
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { parseTableFile } from "@/lib/table-data";
import type { Message } from "@/state/store";
import type { ShelfEntry } from "@/lib/results-shelf";

const { CsvCleaningDiff } = await import("./CsvCleaningDiff");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BEFORE_CSV = "name,amount\nAlice, 100 \nBob,200\n";
const AFTER_TEXT = "Here is the tidy table:\n\n| name | amount |\n| --- | --- |\n| Alice | 100 |\n| Bob | 200 |\n| Carol | 300 |";
const ENTRY: ShelfEntry = {
  id: "table:m2", kind: "table", title: "Here is the tidy table:", detail: "Ada",
  botId: "bot-1", threadId: "t1", messageId: "m2", at: 200, templateId: "clean-csv", tableText: AFTER_TEXT,
};
const message = (over: Partial<Message> & { id: string }): Message => ({
  role: "bot", kind: "text", at: 1, ...over,
} as unknown as Message);
const MESSAGES: Message[] = [
  message({
    id: "m1", role: "user", at: 150,
    attachments: [{ kind: "file", path: "/files/sales.csv", mime: "text/csv", name: "sales.csv" }],
  }),
  message({ id: "m2", at: 200, turnCompletedAt: 200, text: AFTER_TEXT }),
];

class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(_url: URL, _options?: { type: string }) {}
  postMessage(data: { text: string; delimiter: "," | "\t" }) {
    try {
      const table = parseTableFile(data.text, data.delimiter);
      queueMicrotask(() => this.onmessage?.({ data: { table } } as MessageEvent));
    } catch {
      queueMicrotask(() => this.onmessage?.({ data: { error: "format" } } as MessageEvent));
    }
  }
  terminate() {}
}

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const toggle = () => [...host.querySelectorAll("button")].find((node) => node.textContent?.trim() === "See what changed") ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};
const ticks = async (n = 10) => { for (let i = 0; i < n; i++) await Promise.resolve(); };

const anchorClicks: Array<{ href: string; download: string }> = [];
let anchorClickSpy: ReturnType<typeof vi.spyOn>;
let createObjectUrlSpy: ReturnType<typeof vi.spyOn>;
let revokeObjectUrlSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  anchorClicks.length = 0;
  anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    anchorClicks.push({ href: this.href, download: this.download });
  });
  createObjectUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fake");
  revokeObjectUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("fetch", async () => new Response(BEFORE_CSV, { headers: { "content-type": "text/csv" } }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  anchorClickSpy.mockRestore();
  createObjectUrlSpy.mockRestore();
  revokeObjectUrlSpy.mockRestore();
  vi.unstubAllGlobals();
});

function render(entry: ShelfEntry = ENTRY, messages: readonly Message[] = MESSAGES) {
  flushSync(() => root.render(createElement(CsvCleaningDiff, { entry, messages })));
}

describe("CsvCleaningDiff", () => {
  it("shows the before/after diff for a CSV cleaning result, from the file the person sent", async () => {
    render();
    expect(toggle()).not.toBeNull();
    expect(host.querySelector("[data-csv-diff]")).toBeNull();
    await act(async () => {
      click(toggle());
      await ticks(50);
    });
    expect(host.querySelector("[data-csv-diff]")).not.toBeNull();
    expect(text()).toContain("1 cells changed");
    expect(text()).toContain("1 rows added");
    expect(host.querySelector('[data-cell="0:1"]')?.getAttribute("data-diff")).toBe("changed");
    expect(host.querySelector('[data-row-status="added"]')).not.toBeNull();
  });

  it("downloads the decided table under the original file's name", async () => {
    render();
    await act(async () => {
      click(toggle());
      await ticks(50);
    });
    const download = [...host.querySelectorAll("button")].find((node) => node.textContent?.includes("Download the decided table")) ?? null;
    click(download);
    expect(anchorClicks).toEqual([{ href: "blob:fake", download: "sales.csv" }]);
  });

  it("stays hidden when the thread no longer holds the file the table came from", () => {
    render(ENTRY, [message({ id: "m2", at: 200, text: AFTER_TEXT })]);
    expect(toggle()).toBeNull();
    expect(host.querySelector("[data-csv-diff]")).toBeNull();
  });

  it("stays hidden when the result carries no table", () => {
    render({ ...ENTRY, tableText: "A plain reply with no table." }, MESSAGES);
    expect(toggle()).toBeNull();
  });
});
