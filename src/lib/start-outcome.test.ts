// @vitest-environment happy-dom
import { act, createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLocale } from "@/lib/i18n";
import { OUTCOME_TEMPLATES } from "@/lib/outcome-templates";
import type { Action, AppState, Bot } from "@/state/store";
import type { StartOutcome } from "./start-outcome";

const SAMPLE_CSV = "order_id,date,product\n1001,2026-11-02,Wireless Mouse\n";
const fetchMock = vi.fn();
const openBotMock = vi.fn();
const attachThreadMock = vi.fn(async (..._args: unknown[]) => {});
const fileAttachmentFromFileMock = vi.fn(async (..._args: [file: File, anyType?: boolean]) => ({
  kind: "file" as const, id: "att-1", path: "/files/messy-sales.csv", name: "messy-sales.csv", size: 900,
}));

let state: AppState;
let dispatched: Action[] = [];
const onStartedMock = vi.fn();

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    useStore: () => ({ state, dispatch: (action: Action) => { dispatched.push(action); } }),
    openBot: (...args: Parameters<typeof actual.openBot>) => openBotMock(...args),
  };
});
vi.mock("@/lib/systems", () => ({
  attachThread: (...args: unknown[]) => attachThreadMock(...args),
  useSystems: () => ({ systems: [], botDefaults: {}, threadAttachments: {}, loading: false, error: false, refresh: async () => ({}) }),
}));
vi.mock("@/lib/composer-attachments", async (original) => {
  const actual = await original<typeof import("@/lib/composer-attachments")>();
  return { ...actual, fileAttachmentFromFile: (...args: Parameters<typeof actual.fileAttachmentFromFile>) => fileAttachmentFromFileMock(...args) };
});
vi.mock("../components/lazy-screens", () => ({
  NewBotDialog: (props: { readyBotId?: string; onClose: () => void; onCreated?: (bot: Bot) => void }) =>
    createElement("div", { "data-new-bot-dialog": props.readyBotId ?? "" },
      createElement("button", { onClick: () => { props.onCreated?.(makeBot({ id: "bot-new", threadId: "thread-new", name: "New" })); props.onClose(); } }, "Create"),
      createElement("button", { onClick: props.onClose }, "Close dialog")),
}));

const { fetchSampleFile, templateBlocked, useStartOutcome } = await import("./start-outcome");
const { initialState } = await import("@/state/store");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const makeBot = (over: Record<string, unknown> = {}): Bot => ({
  id: "bot-1", threadId: "thread-1", name: "Ada", title: "", description: "",
  hidden: false, messages: [], tasks: [], activity: undefined, yourAccess: "edit",
  modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
  ...over,
}) as unknown as Bot;

const cleanCsv = OUTCOME_TEMPLATES.find((template) => template.id === "clean-csv")!;
const shipFeature = OUTCOME_TEMPLATES.find((template) => template.id === "ship-feature")!;
const weeklyPosts = OUTCOME_TEMPLATES.find((template) => template.id === "weekly-posts")!;

let host: HTMLDivElement;
let root: Root;
let api: StartOutcome | null = null;
function Probe() {
  const start = useStartOutcome({ onStarted: (...args: unknown[]) => onStartedMock(...args) });
  api = start;
  return createElement("div", null,
    start.useError ? createElement("p", { role: "alert" }, start.useError) : null,
    start.dialog);
}
const click = (el: Element | null) => {
  if (!el) throw new Error("missing element");
  flushSync(() => (el as HTMLElement).click());
};
const createButton = () => [...document.querySelectorAll("button")].find((one) => one.textContent?.trim() === "Create") ?? null;
const ticks = async (n = 10) => { for (let i = 0; i < n; i++) await Promise.resolve(); };

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  dispatched = [];
  openBotMock.mockClear();
  onStartedMock.mockClear();
  attachThreadMock.mockClear();
  attachThreadMock.mockImplementation(async (..._args: unknown[]) => {});
  fileAttachmentFromFileMock.mockClear();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    headers: { get: (name: string) => (name === "content-type" ? "text/csv" : null) },
    text: async () => SAMPLE_CSV,
  });
  vi.stubGlobal("fetch", fetchMock);
  state = { ...initialState, connected: true, hydrated: true, bots: [makeBot()], selectedId: "bot-1" };
  api = null;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  flushSync(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function render() {
  flushSync(() => root.render(createElement(Probe)));
}

describe("templateBlocked", () => {
  it("waits for Postiz on the posts job, and nothing else", () => {
    expect(templateBlocked(weeklyPosts, { postiz: { configured: false } })).toBe("onboarding.first.needsPostiz");
    expect(templateBlocked(weeklyPosts, { postiz: { configured: true } })).toBeNull();
    expect(templateBlocked(weeklyPosts, null)).toBe("onboarding.first.needsPostiz");
    expect(templateBlocked(weeklyPosts, {})).toBe("onboarding.first.needsPostiz");
    expect(templateBlocked(cleanCsv, { postiz: { configured: false } })).toBeNull();
    expect(templateBlocked(shipFeature, null)).toBeNull();
  });
});

describe("fetchSampleFile", () => {
  it("uploads the sample once the fetch really returned it", async () => {
    const attachment = await fetchSampleFile(cleanCsv);
    expect(fetchMock).toHaveBeenCalledWith("/samples/messy-sales.csv");
    expect(fileAttachmentFromFileMock).toHaveBeenCalledOnce();
    const file = fileAttachmentFromFileMock.mock.calls[0]![0];
    expect(file.name).toBe("messy-sales.csv");
    expect(file.type).toBe("text/csv");
    expect(attachment?.path).toBe("/files/messy-sales.csv");
  });

  it("refuses the app page in place of a missing file", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      headers: { get: () => "text/html" },
      text: async () => "<!doctype html><html></html>",
    });
    expect(await fetchSampleFile(cleanCsv)).toBeNull();
    expect(fileAttachmentFromFileMock).not.toHaveBeenCalled();
  });

  it("refuses a missing file, a wrong first line, and a failed fetch", async () => {
    fetchMock.mockResolvedValue({ ok: false, headers: { get: () => "text/csv" }, text: async () => "" });
    expect(await fetchSampleFile(cleanCsv)).toBeNull();
    fetchMock.mockResolvedValue({
      ok: true,
      headers: { get: () => "text/csv" },
      text: async () => "something,else\n1,2\n",
    });
    expect(await fetchSampleFile(cleanCsv)).toBeNull();
    fetchMock.mockRejectedValue(new Error("down"));
    expect(await fetchSampleFile(cleanCsv)).toBeNull();
  });

  it("checks each template's own header, and none at all when the template has none", async () => {
    const other = {
      ...cleanCsv,
      id: "other-csv",
      sampleFile: { name: "other.csv", url: "/samples/other.csv" },
      sampleHeader: "id,",
    };
    fetchMock.mockResolvedValue({
      ok: true,
      headers: { get: () => "text/csv" },
      text: async () => "id,name\n1,Ada\n",
    });
    expect(await fetchSampleFile(other)).not.toBeNull();
    fetchMock.mockResolvedValue({
      ok: true,
      headers: { get: () => "text/csv" },
      text: async () => "order_id,date\n1001,2026-11-02\n",
    });
    expect(await fetchSampleFile(other)).toBeNull();
    const noHeader = { ...cleanCsv, id: "no-header-csv", sampleHeader: undefined };
    fetchMock.mockResolvedValue({
      ok: true,
      headers: { get: () => "text/csv" },
      text: async () => "something,else\n1,2\n",
    });
    expect(await fetchSampleFile(noHeader)).not.toBeNull();
  });
});

describe("useStartOutcome", () => {
  it("starts the messy-file job with its sample attached", async () => {
    render();
    await act(async () => {
      api!.startTemplate(cleanCsv);
      await ticks();
    });
    expect(document.querySelector("[data-new-bot-dialog]")?.getAttribute("data-new-bot-dialog")).toBe("agency-data-engineer");
    expect(fetchMock).toHaveBeenCalledWith("/samples/messy-sales.csv");
    await act(async () => {
      click(createButton());
      await ticks();
    });
    expect(dispatched).toContainEqual({
      type: "send", botId: "bot-new",
      text: "Here's a sample messy sales file I attached. Clean it up and give me back a tidy table, and tell me what was wrong with it.\n\n<attached-file path=\"/files/messy-sales.csv\" name=\"messy-sales.csv\" />",
      threadId: "thread-new",
    });
    expect(openBotMock).toHaveBeenCalled();
    expect(onStartedMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ template: cleanCsv, sampleExpected: true, sampleAttached: true }),
    );
    expect(document.querySelector("[data-new-bot-dialog]")).toBeNull();
  });

  it("sends nothing when the sample cannot load, and still opens the chat", async () => {
    fetchMock.mockResolvedValue({ ok: false, headers: { get: () => "text/csv" }, text: async () => "" });
    render();
    await act(async () => {
      api!.startTemplate(cleanCsv);
      await ticks();
    });
    await act(async () => {
      click(createButton());
      await ticks();
    });
    expect(dispatched.some((action) => action.type === "send")).toBe(false);
    expect(openBotMock).toHaveBeenCalled();
    expect(onStartedMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ template: cleanCsv, sampleExpected: true, sampleAttached: false }),
    );
  });

  it("retries the sample download after a failed one, instead of replaying the failure", async () => {
    fetchMock.mockResolvedValue({ ok: false, headers: { get: () => "text/csv" }, text: async () => "" });
    render();
    await act(async () => {
      api!.startTemplate(cleanCsv);
      await ticks();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      click(createButton());
      await ticks();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(dispatched.some((action) => action.type === "send")).toBe(false);
    expect(onStartedMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ template: cleanCsv, sampleExpected: true, sampleAttached: false }),
    );
    fetchMock.mockResolvedValue({
      ok: true,
      headers: { get: (name: string) => (name === "content-type" ? "text/csv" : null) },
      text: async () => SAMPLE_CSV,
    });
    await act(async () => {
      api!.startTemplate(cleanCsv);
      await ticks();
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await act(async () => {
      click(createButton());
      await ticks();
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fileAttachmentFromFileMock).toHaveBeenCalledTimes(1);
    expect(dispatched).toContainEqual({
      type: "send", botId: "bot-new",
      text: "Here's a sample messy sales file I attached. Clean it up and give me back a tidy table, and tell me what was wrong with it.\n\n<attached-file path=\"/files/messy-sales.csv\" name=\"messy-sales.csv\" />",
      threadId: "thread-new",
    });
    expect(onStartedMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ template: cleanCsv, sampleExpected: true, sampleAttached: true }),
    );
  });

  it("starts a person's own file with the ask, never the sample", async () => {
    render();
    await act(async () => {
      api!.startTemplate(cleanCsv, { sample: false });
      await ticks();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => {
      click(createButton());
      await ticks();
    });
    expect(dispatched).toContainEqual({
      type: "send", botId: "bot-new",
      text: "I have a messy CSV to clean. Ask me to attach it, then tell me what is in it and what is messy before you change anything.",
      threadId: "thread-new",
    });
  });

  it("starts a team job in a new chat, not the chat already open", async () => {
    render();
    await act(async () => {
      api!.startTemplate(shipFeature);
      await ticks();
    });
    const created = dispatched.find((action) => action.type === "newBot");
    expect(created).toBeDefined();
    expect(attachThreadMock).not.toHaveBeenCalled();
    await act(async () => {
      await (created as { onCreated?: (bot: Bot) => void }).onCreated?.(makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo" }));
      await ticks();
    });
    expect(attachThreadMock).toHaveBeenCalledWith("thread-2", "system-engineering-team");
    expect(dispatched).toContainEqual({
      type: "send", botId: "bot-2",
      text: "Plan and build the next small feature in this project: scope it first, implement it, then review it and tell me what shipped and what still needs checking.\n\nWhen you reply, end with [done] if the job is finished, or [needs-input] if you need something from me first.",
      threadId: "thread-2",
    });
    expect(dispatched).not.toContainEqual(expect.objectContaining({ type: "send", botId: "bot-1" }));
    expect(openBotMock).toHaveBeenCalled();
  });

  it("carries the person's file, folder names, and skipped inputs into the opening message", async () => {
    const finance = OUTCOME_TEMPLATES.find((template) => template.id === "weekly-finance-review")!;
    render();
    await act(async () => {
      api!.startTemplate(finance, {
        attachments: [{ kind: "file", id: "att-9", path: "/files/budget.csv", name: "budget.csv", size: 100 }],
        folder: { name: "My Project", files: ["a.ts", "b.ts"] },
        missingInputs: ["A budget file"],
      });
      await ticks();
    });
    const created = dispatched.find((action) => action.type === "newBot");
    expect(created).toBeDefined();
    await act(async () => {
      await (created as { onCreated?: (bot: Bot) => void }).onCreated?.(makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo" }));
      await ticks();
    });
    expect(dispatched).toContainEqual({
      type: "send", botId: "bot-2",
      text: "Review my spending this week against my budget: what changed, what is over budget, and one thing I should fix.\n\nProject folder “My Project”\n\nFiles: a.ts, b.ts\n\nMissing inputs (skipped by me): A budget file. Work with what is here and say what is still missing.\n\nWhen you reply, end with [done] if the job is finished, or [needs-input] if you need something from me first.\n\n<attached-file path=\"/files/budget.csv\" name=\"budget.csv\" />",
      threadId: "thread-2",
    });
  });

  it("starts the person's own CSV with the ask and their file, never the sample", async () => {
    render();
    await act(async () => {
      api!.startTemplate(cleanCsv, {
        sample: false,
        attachments: [{ kind: "file", id: "att-9", path: "/files/mine.csv", name: "mine.csv", size: 100 }],
      });
      await ticks();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => {
      click(createButton());
      await ticks();
    });
    expect(dispatched).toContainEqual({
      type: "send", botId: "bot-new",
      text: "I have a messy CSV to clean. Ask me to attach it, then tell me what is in it and what is messy before you change anything.\n\n<attached-file path=\"/files/mine.csv\" name=\"mine.csv\" />",
      threadId: "thread-new",
    });
  });

  it("a suggested bot opens the review without sending anything on create", async () => {
    render();
    await act(async () => {
      api!.startRecommendation({ id: "agency-data-engineer", kind: "bot", name: "Data Engineer", outcome: "A tidy table.", score: 1, terms: ["csv"] });
      await ticks();
    });
    expect(document.querySelector("[data-new-bot-dialog]")?.getAttribute("data-new-bot-dialog")).toBe("agency-data-engineer");
    await act(async () => {
      click(createButton());
      await ticks();
    });
    expect(dispatched.filter((action) => action.type === "send")).toEqual([]);
  });

  it("a team job with no bot creates one first, then attaches the team", async () => {
    state = { ...state, bots: [] };
    render();
    await act(async () => {
      api!.startTemplate(shipFeature);
      await ticks();
    });
    const created = dispatched.find((action) => action.type === "newBot");
    expect(created).toBeDefined();
    expect(attachThreadMock).not.toHaveBeenCalled();
    await act(async () => {
      await (created as { onCreated?: (bot: Bot) => void }).onCreated?.(makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo" }));
      await ticks();
    });
    expect(attachThreadMock).toHaveBeenCalledWith("thread-2", "system-engineering-team");
    expect(dispatched).toContainEqual(expect.objectContaining({ type: "send", botId: "bot-2" }));
  });

  it("a failed team start says so and offers a retry", async () => {
    attachThreadMock.mockRejectedValue(new Error("down"));
    render();
    await act(async () => {
      api!.startTemplate(shipFeature);
      await ticks();
    });
    const created = dispatched.find((action) => action.type === "newBot");
    expect(created).toBeDefined();
    await act(async () => {
      await (created as { onCreated?: (bot: Bot) => void }).onCreated?.(makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo" }));
      await ticks();
    });
    expect(host.textContent).toContain("Could not start that chat. Try again.");
  });
});
