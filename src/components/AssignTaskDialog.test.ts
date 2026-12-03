// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  state: {
    bots: [
      { id: "scout", name: "Scout", color: "green" },
      { id: "scribe", name: "Scribe", color: "blue" },
    ],
    groups: [{ id: "room-1", name: "Review", memberIds: ["scout"], defaultResponder: { kind: "member", botId: "scout" } }],
  } as Record<string, unknown>,
  dispatch: vi.fn(),
}));
vi.mock("@/state/store", () => ({ useStore: () => store }));
const tasksApi = vi.hoisted(() => ({ createTask: vi.fn() }));
vi.mock("@/lib/tasks", () => ({ createTask: tasksApi.createTask, ASSIGNMENTS_CHANGED: "sanremes:assignments-changed" }));

import { AssignTaskDialog } from "./AssignTaskDialog";

function typeInto(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

it("assigns the task to the chosen bot and links it to the chat it came from", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  tasksApi.createTask.mockResolvedValue({ task: { id: "task-1" } });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onClose = vi.fn();
  await act(async () => root.render(createElement(AssignTaskDialog, {
    sourceKind: "bot", sourceOwnerId: "scout", sourceThreadId: "t-main", sourceThreadTitle: "Main chat",
    contextText: "Triage the inbox\nClear every unread message.", onClose,
  })));
  try {
    const scout = [...document.querySelectorAll("[role=radio]")].find((el) => el.textContent === "Scout") as HTMLElement;
    await act(async () => scout.click());
    const title = document.querySelector("input")!;
    expect(title.value).toBe("Triage the inbox");
    const assign = [...document.querySelectorAll("button")].find((el) => el.textContent === "Assign task") as HTMLElement;
    await act(async () => assign.click());
    await vi.waitFor(() => expect(tasksApi.createTask).toHaveBeenCalled());
    expect(tasksApi.createTask).toHaveBeenCalledWith({
      title: "Triage the inbox",
      goal: "Triage the inbox\nClear every unread message.",
      assigneeBotId: "scout",
      sourceThreadId: "t-main",
      sourceThreadTitle: "Main chat",
      sourceKind: "bot",
      sourceOwnerId: "scout",
    });
    expect(onClose).toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it("offers a room through its lead bot", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(AssignTaskDialog, {
    sourceKind: "bot", sourceOwnerId: "scout", sourceThreadId: "t-main", sourceThreadTitle: "Main chat",
    contextText: "Triage the inbox", onClose: () => {},
  })));
  try {
    const room = [...document.querySelectorAll("[role=radio]")].find((el) => el.textContent?.includes("Review")) as HTMLElement;
    expect(room.textContent).toContain("Scout");
    await act(async () => room.click());
    expect(([...document.querySelectorAll("button")].find((el) => el.textContent === "Assign task") as HTMLButtonElement).disabled).toBe(false);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
