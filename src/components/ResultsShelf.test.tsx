// @vitest-environment happy-dom
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { toLocalTimeInput } from "@/lib/routine-calendar";
import { parseTableFile } from "@/lib/table-data";
import type { AppState, Bot, Group, Message } from "@/state/store";
import { listSavedTemplates } from "@/lib/saved-templates";

const fixture = vi.hoisted(() => ({
  api: vi.fn(),
  dispatch: vi.fn(),
  openBot: vi.fn(),
  openWindow: vi.fn(),
  state: {} as AppState,
}));
vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    api: (...args: unknown[]) => fixture.api(...args),
    useStore: () => ({ state: fixture.state, dispatch: fixture.dispatch }),
    openBot: (...args: unknown[]) => fixture.openBot(...args),
  };
});

const { ResultsShelf } = await import("./ResultsShelf");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TABLE_TEXT = "Here is the tidy table:\n\n| order_id | product |\n| --- | --- |\n| 1001 | Wireless Mouse |";
const message = (over: Partial<Message> & { id: string }): Message => ({
  role: "bot", kind: "text", at: 1, ...over,
} as unknown as Message);
const bot = (over: Partial<Bot> & { id: string; threadId: string }): Bot => ({
  name: "Ada", messages: [], tasks: [], hidden: false, ...over,
} as unknown as Bot);
const group = (over: Partial<Group> & { id: string; threadId: string }): Group => ({
  name: "Room", messages: [], tasks: [], memberIds: [], ...over,
} as unknown as Group);

let host: HTMLDivElement;
let root: Root;
const text = () => host.textContent ?? "";
const row = (title: string) => [...host.querySelectorAll("li")].find((li) => li.textContent?.includes(title)) ?? null;
const rowButton = (title: string, label: string) =>
  [...(row(title)?.querySelectorAll("button") ?? [])].find((node) => node.textContent?.trim() === label) ?? null;
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};
const ticks = async (n = 10) => { for (let i = 0; i < n; i++) await Promise.resolve(); };

const anchorClicks: Array<{ href: string; download: string }> = [];
let anchorClickSpy: ReturnType<typeof vi.spyOn>;

const BEFORE_CSV = "order_id,product\n1001,Wireless Mouse \n1002,Keyboard\n";

/** The table-file worker, run on the test thread: the diff reads the original file through it. */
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

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  anchorClicks.length = 0;
  fixture.api.mockReset();
  fixture.dispatch.mockReset();
  fixture.openBot.mockReset();
  fixture.openWindow.mockReset();
  fixture.api.mockResolvedValue({ path: "/home/user/Downloads/sales.csv" });
  anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    anchorClicks.push({ href: this.href, download: this.download });
  });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fake");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("fetch", async () => new Response(BEFORE_CSV, { headers: { "content-type": "text/csv" } }));
  window.open = fixture.openWindow as unknown as typeof window.open;
  fixture.state = {
    ...initialState,
    config: {
      ...initialState.config,
      onboarding: {
        completedAt: "2026-11-30", version: 1, reelSeen: false, hintsSeen: [],
        firstWin: { threadId: "t1", templateId: "clean-csv", startedAt: 100 },
      },
    },
    bots: [
      bot({ id: "bot-1", threadId: "t1", name: "Ada", messages: [
        message({
          id: "m1", role: "user", at: 150,
          attachments: [{ kind: "file", path: "/files/sales.csv", mime: "text/csv", name: "sales.csv" }],
        }),
        message({ id: "m2", at: 200, turnCompletedAt: 200, text: TABLE_TEXT }),
      ] }),
      bot({ id: "bot-2", threadId: "t2", name: "Bo", messages: [message({ id: "m3", at: 300, dataResult: { botId: "bot-2", cardId: "c1", title: "Sales by product", kind: "table" } })] }),
      bot({ id: "bot-3", threadId: "t3", name: "Cy", messages: [message({ id: "m4", at: 400, attachments: [{ kind: "file", path: "/files/report.pdf", mime: "application/pdf", name: "report.pdf" }] })] }),
      bot({ id: "bot-4", threadId: "t4", name: "Di", messages: [message({ id: "m5", at: 500, text: "A plain reply with no result." })] }),
    ],
    groups: [],
  } as unknown as AppState;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  anchorClickSpy.mockRestore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function render() {
  flushSync(() => root.render(createElement(ResultsShelf)));
}

describe("ResultsShelf", () => {
  it("lists the completed results with Open, Download, and Go to chat — and nothing else", () => {
    render();
    expect(text()).toContain("Results");
    expect(text()).toContain("Here is the tidy table:");
    expect(text()).toContain("Sales by product");
    expect(text()).toContain("report.pdf");
    expect(text()).not.toContain("A plain reply with no result.");
    for (const title of ["Here is the tidy table:", "Sales by product", "report.pdf"]) {
      expect(rowButton(title, "Open")).not.toBeNull();
      expect(rowButton(title, "Download")).not.toBeNull();
      expect(rowButton(title, "Go to chat")).not.toBeNull();
    }
  });

  it("stays hidden until a first result lands", () => {
    fixture.state = { ...fixture.state, bots: [bot({ id: "bot-4", threadId: "t4", name: "Di", messages: [message({ id: "m5", at: 500, text: "A plain reply." })] })] } as unknown as AppState;
    render();
    expect(text()).not.toContain("Results");
  });

  it("opens a table result in its chat and focuses the message", () => {
    render();
    click(rowButton("Here is the tidy table:", "Open"));
    expect(fixture.openBot).toHaveBeenCalled();
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "focusMessage", threadId: "t1", messageId: "m2" });
  });

  it("opens a data result on its card, and downloads it as CSV to a saved path", async () => {
    render();
    click(rowButton("Sales by product", "Open"));
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "openDataResult", botId: "bot-2", cardId: "c1" });
    await act(async () => {
      click(rowButton("Sales by product", "Download"));
      await ticks();
    });
    expect(fixture.api).toHaveBeenCalledWith("/api/bots/bot-2/data/export", expect.objectContaining({ method: "POST" }));
    expect(text()).toContain("Saved to /home/user/Downloads/sales.csv");
  });

  it("opens a room's data result on its own bot, and exports it from that bot", async () => {
    fixture.state = {
      ...fixture.state,
      groups: [group({
        id: "g-1", threadId: "tg", name: "Room",
        messages: [message({ id: "m9", at: 900, dataResult: { botId: "bot-2", cardId: "c9", title: "Room sales", kind: "table" } })],
      })],
    } as unknown as AppState;
    render();
    click(rowButton("Room sales", "Open"));
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "openDataResult", botId: "bot-2", cardId: "c9" });
    await act(async () => {
      click(rowButton("Room sales", "Download"));
      await ticks();
    });
    expect(fixture.api).toHaveBeenCalledWith("/api/bots/bot-2/data/export", expect.objectContaining({ method: "POST" }));
  });

  it("downloads a table as CSV and a file from its attachment URL", () => {
    render();
    click(rowButton("Here is the tidy table:", "Download"));
    expect(anchorClicks[0]).toEqual({ href: "blob:fake", download: "Here is the tidy table:.csv" });
    click(rowButton("report.pdf", "Download"));
    expect(anchorClicks[1]).toEqual({ href: expect.stringContaining("/api/attachments/report.pdf"), download: "report.pdf" });
  });

  it("lets a result row's actions wrap instead of clipping in a narrow chat", () => {
    render();
    for (const title of ["Here is the tidy table:", "Sales by product", "report.pdf"]) {
      const entry = row(title);
      expect(entry).not.toBeNull();
      const rowBox = entry!.querySelector("div");
      expect(rowBox?.className).toContain("flex-wrap");
      const open = rowButton(title, "Open");
      expect(open?.parentElement?.className).toContain("flex-wrap");
    }
  });

  it("goes to the chat a result came from", () => {
    render();
    click(rowButton("report.pdf", "Go to chat"));
    expect(fixture.openBot).toHaveBeenCalled();
  });

  it("shows results from threads the client never opened, once the server answers", async () => {
    fixture.api.mockImplementation(async (path: string) => path === "/api/results"
      ? { entries: [{ id: "data:m9", kind: "data", title: "Elsewhere sales", detail: "Zed", botId: "bot-9", threadId: "t9", messageId: "m9", at: 900, cardId: "c9" }] }
      : { path: "/home/user/Downloads/sales.csv" });
    render();
    expect(text()).not.toContain("Elsewhere sales");
    await act(async () => { await ticks(50); });
    expect(text()).toContain("Elsewhere sales");
    expect(text()).toContain("Sales by product");
  });

  it("shows a result that exists only on the server in the library, and opens its unloaded chat", async () => {
    fixture.api.mockImplementation(async (path: string) => {
      if (path === "/api/results/library") {
        return { entries: [{ id: "table:m9", kind: "table", title: "Elsewhere table", detail: "Zed", botId: "bot-9", threadId: "t9", messageId: "m9", at: 900, tableText: TABLE_TEXT }] };
      }
      if (path === "/api/results") return { entries: [] };
      return { path: "/home/user/Downloads/sales.csv" };
    });
    render();
    expect(text()).not.toContain("Elsewhere table");
    const viewAll = [...host.querySelectorAll("button")].find((node) => node.textContent?.trim() === "View all results") ?? null;
    click(viewAll);
    await act(async () => { await ticks(50); });
    expect(host.querySelector("[data-results-library]")?.textContent).toContain("Elsewhere table");
    const title = [...host.querySelectorAll("[data-results-library] button")].find((node) => node.textContent?.trim() === "Elsewhere table") ?? null;
    click(title);
    expect(fixture.openBot).not.toHaveBeenCalled();
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "select", id: "bot-9" });
    expect(fixture.dispatch).toHaveBeenCalledWith({ type: "focusMessage", threadId: "t9", messageId: "m9" });
  });

  it("keeps the loaded chats' results when the server fetch fails", async () => {
    fixture.api.mockImplementation(async (path: string) => {
      if (path === "/api/results") throw new Error("down");
      return { path: "/home/user/Downloads/sales.csv" };
    });
    render();
    await act(async () => { await ticks(50); });
    expect(text()).toContain("Sales by product");
    expect(text()).toContain("report.pdf");
  });

  it("saves the first-win result as a reusable template, without its file", () => {
    render();
    const save = rowButton("Here is the tidy table:", "Save as template");
    expect(save).not.toBeNull();
    click(save);
    expect(listSavedTemplates()).toHaveLength(1);
    expect(listSavedTemplates()[0]?.sourceTemplateId).toBe("clean-csv");
    expect(listSavedTemplates()[0]?.firstTask).toContain("Ask me to attach it");
    expect(text()).toContain("Saved as a template");
    expect(rowButton("Sales by product", "Save as template")).toBeNull();
  });

  it("saves the prompt actually sent for the run, not the built-in first step", () => {
    const sent = "Clean my own sales file. Ask me to attach it, then show me what is messy.\n\n<attached-file path=\"/files/sales.csv\" name=\"sales.csv\" />";
    fixture.state.bots[0]!.messages = [
      message({ id: "m1", role: "user", at: 150, text: sent }),
      ...fixture.state.bots[0]!.messages,
    ];
    render();
    click(rowButton("Here is the tidy table:", "Save as template"));
    const saved = listSavedTemplates()[0];
    expect(saved?.sourceTemplateId).toBe("clean-csv");
    expect(saved?.firstTask).toBe("Clean my own sales file. Ask me to attach it, then show me what is messy.");
    expect(saved?.firstTask).not.toContain("attached-file");
  });

  it("shows the before/after diff on the CSV cleaning result, from the file the person sent", async () => {
    render();
    const show = rowButton("Here is the tidy table:", "See what changed");
    expect(show).not.toBeNull();
    expect(host.querySelector("[data-csv-diff]")).toBeNull();
    await act(async () => {
      click(show);
      await ticks(50);
    });
    expect(host.querySelector("[data-csv-diff]")).not.toBeNull();
    expect(text()).toContain("1 cells changed");
    expect(text()).toContain("0 rows added");
    expect(text()).toContain("1 rows removed");
    expect(rowButton("Sales by product", "See what changed")).toBeNull();
  });

  it("turns a result into a weekly routine from the ask behind it", () => {
    fixture.state = {
      ...fixture.state,
      bots: [
        bot({ id: "bot-1", threadId: "t1", name: "Ada", messages: [
          message({ id: "m1", role: "user", at: 100, text: "tidy the sales table" }),
          message({ id: "m2", at: 200, turnCompletedAt: 200, text: TABLE_TEXT }),
        ] }),
        bot({ id: "bot-2", threadId: "t2", name: "Bo", messages: [message({ id: "m3", at: 300, dataResult: { botId: "bot-2", cardId: "c1", title: "Sales by product", kind: "table" } })] }),
      ],
    } as unknown as AppState;
    render();
    const repeat = rowButton("Here is the tidy table:", "Repeat weekly");
    expect(repeat).not.toBeNull();
    click(repeat);
    expect(fixture.dispatch).toHaveBeenCalledWith({
      type: "createRoutine",
      input: expect.objectContaining({
        name: "Here is the tidy table:",
        prompt: "tidy the sales table",
        target: "bot",
        botId: "bot-1",
        resultsThreadId: "t1",
        schedule: { type: "daily", time: toLocalTimeInput(200), weekdays: [new Date(200).getDay()] },
      }),
    });
    expect(text()).toContain("Repeating weekly");
    expect(rowButton("Sales by product", "Repeat weekly")).toBeNull();
  });
});
