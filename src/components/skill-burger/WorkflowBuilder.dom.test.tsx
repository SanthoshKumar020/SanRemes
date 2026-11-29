// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { onCase, type Workflow } from "../../../shared/skill-burger/format";
import type { SavedWorkflow } from "@/lib/skill-burger";

const fixture = vi.hoisted(() => ({ api: vi.fn(), dispatch: vi.fn(), bots: [] as Array<{ id: string; name: string; threadId: string; hidden?: boolean }> }));
vi.mock("@/state/api", () => ({ api: (...args: unknown[]) => fixture.api(...args), ApiError: class ApiError extends Error { status: number; constructor(message: string, status: number) { super(message); this.status = status; } } }));
vi.mock("@/state/store-select", () => ({
  useStoreDispatch: () => fixture.dispatch,
  useStoreSelector: (selector: (state: { bots: typeof fixture.bots }) => unknown) => selector({ bots: fixture.bots }),
}));

const { WorkflowBuilder } = await import("./WorkflowBuilder");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const workflow: Workflow = {
  version: 1, summary: "Files new support email", args: {},
  steps: [
    { id: "s1", kind: "app", app: "gmail", tool: "GMAIL_FETCH_EMAILS", label: "Fetch emails", args: {} },
    { id: "d1", kind: "decide", label: "What kind of email", cases: ["support", "sales"], prompt: "Which?" },
    { id: "c1", kind: "app", app: "linear", tool: "LINEAR_CREATE_ISSUE", label: "Create issue", args: {}, when: onCase("d1", "support") },
    { id: "s2", kind: "app", app: "slack", tool: "SLACK_SEND_MESSAGE", label: "Tell the team", args: {} },
  ],
};
const skill: SavedWorkflow = {
  name: "files-new-support-email", summary: "Files new support email", sha256: "a".repeat(64), savedAt: "2026-11-30",
  layers: workflow.steps.map((step) => ({ kind: step.kind, label: step.label })), args: [], botId: "scout", canChange: true,
};

let host: HTMLDivElement;
let root: Root;
const flush = async () => { await act(async () => { await new Promise((done) => setTimeout(done, 0)); }); };
const labels = () => [...host.querySelectorAll("[data-workflow-step]")].map((row) => row.textContent?.replace(/\s+/g, " ").trim());
const click = async (button: HTMLElement | undefined | null) => { expect(button).toBeTruthy(); await act(async () => { button!.click(); }); await flush(); };

beforeEach(() => {
  fixture.api.mockReset();
  fixture.dispatch.mockReset();
  fixture.bots = [{ id: "scout", name: "Scout", threadId: "t1" }];
  fixture.api.mockImplementation(async (_path: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return { skill: { ...skill, sha256: "b".repeat(64) } };
    return { workflow };
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("shows the steps as a numbered sequence, moves one, saves the new order and runs it", async () => {
  await act(async () => root.render(createElement(WorkflowBuilder, { skill, onClose: () => {} })));
  await flush();
  await flush();
  expect(labels()).toEqual([
    expect.stringContaining("1Fetch emails"),
    expect.stringContaining("2What kind of email"),
    expect.stringContaining("3Create issue"),
    expect.stringContaining("4Tell the team"),
  ]);
  expect(host.textContent).toContain("If What kind of email: support");

  await click([...host.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === "Move “Tell the team” up"));
  expect(labels().map((label) => label?.slice(0, 1))).toEqual(["1", "2", "3", "4"]);
  expect(labels()[2]).toContain("Tell the team");
  expect(labels()[3]).toContain("Create issue");

  await click([...host.querySelectorAll("button")].find((button) => button.textContent === "Save order"));
  expect(fixture.api).toHaveBeenCalledWith(expect.stringContaining("/api/skill-burgers/files-new-support-email"),
    expect.objectContaining({ method: "PATCH" }));
  const patch = fixture.api.mock.calls.find((call) => (call[1] as RequestInit | undefined)?.method === "PATCH");
  expect(patch).toBeTruthy();
  const sent = (JSON.parse(String((patch![1] as RequestInit).body)) as { workflow: Workflow }).workflow;
  expect(sent.steps.map((step) => step.id)).toEqual(["s1", "d1", "s2", "c1"]);
  await flush();
  expect(host.textContent).toContain("Order saved");

  await click(host.querySelector('[data-run-burger="files-new-support-email"]'));
  expect(fixture.dispatch).toHaveBeenCalledWith({ type: "select", id: "scout" });
  expect(fixture.dispatch).toHaveBeenCalledWith({ type: "send", botId: "scout", text: "/files-new-support-email", threadId: "t1" });
});

it("refuses a case step moved above its decide step", async () => {
  await act(async () => root.render(createElement(WorkflowBuilder, { skill, onClose: () => {} })));
  await flush();
  await flush();
  await click([...host.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === "Move “Create issue” up"));
  expect(labels()[2]).toContain("Create issue");
  expect(host.textContent).toContain("has to stay after the decision it belongs to");
  expect(fixture.api.mock.calls.filter((call) => (call[1] as RequestInit | undefined)?.method === "PATCH")).toHaveLength(0);
});
