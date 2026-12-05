// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ state: {} as Record<string, unknown>, dispatch: vi.fn() }));
vi.mock("@/state/store", () => ({ useStore: () => store }));

import { HandoffDialog } from "./HandoffDialog";

const members = [
  { id: "scout", name: "Scout", color: "green" },
  { id: "scribe", name: "Scribe", color: "blue" },
] as any;
const contextMessage = { id: "m1", role: "user", kind: "text", text: "Review the draft", at: 1 } as any;

function typeInto(input: HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

it("sends the handoff as one message in the same thread, naming the recipient and carrying the note", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onClose = vi.fn();
  await act(async () => root.render(createElement(HandoffDialog, {
    groupId: "room-1", threadId: "t-main", members, contextMessage, onClose,
  })));
  try {
    const scout = [...document.querySelectorAll("[role=radio]")].find((el) => el.textContent?.includes("Scout")) as HTMLElement;
    await act(async () => scout.click());
    const note = document.querySelector("textarea")!;
    expect(note.placeholder).toBe("What is done, what remains, and anything to watch out for…");
    await act(async () => typeInto(note, "Draft is done, review remains."));
    const send = [...document.querySelectorAll("button")].find((el) => el.textContent === "Hand off") as HTMLElement;
    await act(async () => send.click());
    expect(store.dispatch).toHaveBeenCalledWith({
      type: "sendGroup",
      groupId: "room-1",
      threadId: "t-main",
      text: "@Scout\nHandoff: Draft is done, review remains.\nFrom: \"Review the draft\"",
      mentions: ["scout"],
    });
    expect(onClose).toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});

it("keeps Hand off disabled until a recipient and a note are both given", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  store.dispatch.mockClear();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(HandoffDialog, {
    groupId: "room-1", threadId: "t-main", members, contextMessage, onClose: () => {},
  })));
  try {
    const send = [...document.querySelectorAll("button")].find((el) => el.textContent === "Hand off") as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    const scout = [...document.querySelectorAll("[role=radio]")].find((el) => el.textContent?.includes("Scout")) as HTMLElement;
    await act(async () => scout.click());
    expect(send.disabled).toBe(true);
    await act(async () => typeInto(document.querySelector("textarea")!, "Take it from here."));
    expect(send.disabled).toBe(false);
    expect(store.dispatch).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
