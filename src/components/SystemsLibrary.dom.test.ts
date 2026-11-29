// @vitest-environment happy-dom
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Action, AppState, Bot } from "@/state/store";

let state: AppState;
let dispatched: Action[] = [];

const cannedSystems = [
  {
    id: "system-job-application",
    name: "Job Application",
    description: "Data Engineer hunt",
    objective: "Apply truthfully.",
    instructions: "Never invent experience.",
    contextSources: [],
    outputFormat: { kind: "text" },
    allowedTools: [],
    builtin: true,
    version: 1,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "system-code-review",
    name: "Code Review",
    description: "Review with file and line references",
    objective: "Find real problems.",
    instructions: "Cite file and line.",
    contextSources: [],
    outputFormat: { kind: "text" },
    allowedTools: [],
    version: 2,
    createdAt: 0,
    updatedAt: 0,
  },
];

let stored: typeof cannedSystems = [];

const apiMock = vi.fn(async (path: string, init?: { method?: string; body?: string }) => {
  if (path === "/api/systems" && (init?.method ?? "GET") === "GET") {
    return { systems: stored, botDefaults: {}, threadAttachments: {} };
  }
  if (path === "/api/systems" && init?.method === "POST") {
    const input = JSON.parse(init.body ?? "{}");
    const record = { ...input, id: "system-new", version: 1, createdAt: 0, updatedAt: 0 };
    stored = [...stored, record];
    return record;
  }
  throw new Error(`unexpected api call ${init?.method ?? "GET"} ${path}`);
});

vi.mock("@/state/store", async (original) => {
  const actual = await original<typeof import("@/state/store")>();
  return {
    ...actual,
    api: apiMock,
    useStore: () => ({ state, dispatch: (action: Action) => { dispatched.push(action); } }),
  };
});

const { SystemsLibrary } = await import("./SystemsLibrary");
const { initialState } = await import("@/state/store");

const makeBot = (over: Record<string, unknown> = {}): Bot => ({
  id: "bot-1", threadId: "thread-1", name: "Ada", title: "", description: "",
  hidden: false, messages: [], tasks: [], activity: undefined, yourAccess: "edit",
  modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
  color: "green",
  ...over,
}) as unknown as Bot;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  stored = [...cannedSystems];
  apiMock.mockClear();
  dispatched = [];
  state = { ...initialState, bots: [makeBot()], instances: [] };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => { root.unmount(); });
  host.remove();
});

async function renderLibrary(): Promise<void> {
  await act(async () => {
    root.render(createElement(SystemsLibrary));
  });
  await act(async () => {});
}

describe("SystemsLibrary", () => {
  it("lists the Systems with their version", async () => {
    await renderLibrary();
    expect(host.textContent).toContain("Job Application");
    expect(host.textContent).toContain("Code Review");
    expect(host.textContent).toContain("Version 1");
    expect(host.textContent).toContain("Version 2");
  });

  it("opens the builder and saves a new System", async () => {
    await renderLibrary();
    const newButton = Array.from(host.querySelectorAll("button")).find((button) => button.textContent === "New System");
    expect(newButton).toBeDefined();
    await act(async () => { newButton!.click(); });
    const nameInput = host.querySelector("#system-name") as HTMLInputElement | null;
    expect(nameInput).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
      setter.call(nameInput!, "Interview Prep");
      nameInput!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const saveButton = Array.from(host.querySelectorAll("button")).find((button) => button.textContent === "Save");
    await act(async () => { saveButton!.click(); });
    await act(async () => {});
    expect(apiMock).toHaveBeenCalledWith("/api/systems", expect.objectContaining({ method: "POST" }));
    expect(host.textContent).toContain("Interview Prep");
  });

  it("shows the empty state when there are no Systems", async () => {
    stored = [];
    await renderLibrary();
    expect(host.textContent).toContain("No Systems yet.");
  });

  it("imports a shared file as a new System, without the sender's id or version", async () => {
    await renderLibrary();
    const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.getAttribute("aria-label")).toBe("Import from file");
    const file = new File([JSON.stringify({ ...cannedSystems[0], id: "someone-elses-id", version: 9 })], "job-application.system.json", { type: "application/json" });
    Object.defineProperty(input, "files", { value: [file] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => {});
    const posted = apiMock.mock.calls.filter(([path, init]) => path === "/api/systems" && init?.method === "POST");
    expect(posted).toHaveLength(1);
    const body = JSON.parse(posted[0]![1]!.body!);
    expect(body).not.toHaveProperty("id");
    expect(body).not.toHaveProperty("version");
    expect(body).toMatchObject({ name: "Job Application", instructions: "Never invent experience." });
  });

  it("says so when the file is not a System", async () => {
    await renderLibrary();
    const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File(["not a system"], "broken.system.json", { type: "application/json" });
    Object.defineProperty(input, "files", { value: [file] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => {});
    expect(apiMock.mock.calls.filter(([path, init]) => path === "/api/systems" && init?.method === "POST")).toHaveLength(0);
    expect(host.textContent).toContain("That file is not a System. Try another file.");
  });

  it("exports a System as a file from its row menu", async () => {
    await renderLibrary();
    const downloads: string[] = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { downloads.push(this.download); };
    vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:system", revokeObjectURL: () => {} });
    try {
      const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="Job Application"]')!;
      await act(async () => { trigger.click(); });
      await act(async () => {});
      const item = Array.from(document.body.querySelectorAll('[role="menuitem"]')).find((entry) => entry.textContent === "Export as file") as HTMLElement;
      expect(item).toBeDefined();
      await act(async () => { item.click(); });
      expect(downloads).toEqual(["job-application.system.json"]);
    } finally {
      HTMLAnchorElement.prototype.click = click;
      vi.unstubAllGlobals();
    }
  });
});
