import { describe, expect, it } from "vitest";
import { EMPTY_PANES, PANES_MAX, addPaneOptimistic, isPaneOpen, messagesForSend, panesFull, panesOpen, reducePanes, reducePanesForMessage, removePaneOptimistic, type PanesState } from "./panes";
import { initialState, type AppState, type Message } from "./store";

const text = (id: string, parentId: string | null = null): Message =>
  ({ id, role: "user", kind: "text", text: id, at: 1, parentId });

function stateWith(panes: PanesState): AppState {
  return { ...initialState, panes };
}

function opened(threadId: string, ownerId = "B") {
  return reducePanes(stateWith(EMPTY_PANES),
    { type: "openPane", kind: "bot", ownerId, threadId, loadId: `load-${threadId}` });
}

describe("reducePanes", () => {
  it("opens a pane loading, and focuses it", () => {
    const next = opened("t1");
    expect(next.panes.panes).toHaveLength(1);
    expect(next.panes.panes[0]).toMatchObject({ kind: "bot", ownerId: "B", threadId: "t1", loading: true, messages: [] });
    expect(next.panes.activeId).toBe("t1");
    expect(panesOpen(next)).toBe(true);
  });

  it("opening a pane that is already open only focuses it", () => {
    const first = opened("t1");
    const loaded = reducePanes(first, { type: "paneLoaded", threadId: "t1", loadId: "load-t1", messages: [text("m1")], activeLeafId: "m1" });
    const again = reducePanes(loaded, { type: "openPane", kind: "bot", ownerId: "B", threadId: "t1", loadId: "load-x" });
    expect(again.panes.panes).toHaveLength(1);
    expect(again.panes.panes[0]!.messages).toHaveLength(1);
    expect(again.panes.activeId).toBe("t1");
  });

  it("refuses a fifth pane", () => {
    let state = stateWith(EMPTY_PANES);
    for (let i = 0; i < PANES_MAX; i++) {
      state = reducePanes(state, { type: "openPane", kind: "bot", ownerId: "B", threadId: `t${i}`, loadId: `l${i}` });
    }
    expect(panesFull(state)).toBe(true);
    const refused = reducePanes(state, { type: "openPane", kind: "bot", ownerId: "B", threadId: "t5", loadId: "l5" });
    expect(refused.panes.panes).toHaveLength(PANES_MAX);
    expect(isPaneOpen(refused, "t5")).toBe(false);
  });

  it("loads a pane's messages, keeping live ones the load did not know", () => {
    const open = opened("t1");
    const live = reducePanes(open, { type: "paneMessage", threadId: "t1", message: text("live") });
    const loaded = reducePanes(live, { type: "paneLoaded", threadId: "t1", loadId: "load-t1", messages: [text("m1"), text("m2")], activeLeafId: "m2" });
    expect(loaded.panes.panes[0]!.messages.map((message) => message.id)).toEqual(["m1", "m2", "live"]);
    expect(loaded.panes.panes[0]!.loading).toBe(false);
    expect(loaded.panes.panes[0]!.activeLeafId).toBe("m2");
  });

  it("ignores a load for a stale load id", () => {
    const open = opened("t1");
    const next = reducePanes(open, { type: "paneLoaded", threadId: "t1", loadId: "stale", messages: [text("m1")], activeLeafId: "m1" });
    expect(next.panes.panes[0]!.loading).toBe(true);
    expect(next.panes.panes[0]!.messages).toHaveLength(0);
  });

  it("marks a failed load, and only for the pane that failed", () => {
    let state = opened("t1");
    state = reducePanes(state, { type: "openPane", kind: "bot", ownerId: "B", threadId: "t2", loadId: "load-t2" });
    const next = reducePanes(state, { type: "paneLoadFailed", threadId: "t1", loadId: "load-t1" });
    expect(next.panes.panes[0]!.loadFailed).toBe(true);
    expect(next.panes.panes[0]!.loading).toBe(false);
    expect(next.panes.panes[1]!.loadFailed).toBe(false);
  });

  it("appends live messages to their pane only, and advances the leaf", () => {
    let state = opened("t1");
    state = reducePanes(state, { type: "openPane", kind: "bot", ownerId: "B", threadId: "t2", loadId: "load-t2" });
    state = reducePanes(state, { type: "paneLoaded", threadId: "t1", loadId: "load-t1", messages: [text("m1")], activeLeafId: "m1" });
    const next = reducePanes(state, { type: "paneMessage", threadId: "t1", message: text("m2", "m1") });
    expect(next.panes.panes[0]!.messages.map((message) => message.id)).toEqual(["m1", "m2"]);
    expect(next.panes.panes[0]!.activeLeafId).toBe("m2");
    expect(next.panes.panes[1]!.messages).toHaveLength(0);
  });

  it("a patch never appends a message once the pane has loaded", () => {
    const open = opened("t1");
    const loaded = reducePanes(open, { type: "paneLoaded", threadId: "t1", loadId: "load-t1", messages: [text("m1")], activeLeafId: "m1" });
    const next = reducePanes(loaded, { type: "paneMessage", threadId: "t1", message: text("m2"), patch: true });
    expect(next.panes.panes[0]!.messages).toHaveLength(1);
  });

  it("closing a pane focuses the last one left", () => {
    let state = opened("t1");
    state = reducePanes(state, { type: "openPane", kind: "bot", ownerId: "B", threadId: "t2", loadId: "load-t2" });
    state = reducePanes(state, { type: "openPane", kind: "bot", ownerId: "B", threadId: "t3", loadId: "load-t3" });
    const next = reducePanes(state, { type: "closePane", threadId: "t3" });
    expect(next.panes.panes.map((pane) => pane.threadId)).toEqual(["t1", "t2"]);
    expect(next.panes.activeId).toBe("t2");
  });

  it("closing the last pane leaves no panes open", () => {
    const open = opened("t1");
    const next = reducePanes(open, { type: "closePane", threadId: "t1" });
    expect(next.panes).toEqual(EMPTY_PANES);
    expect(panesOpen(next)).toBe(false);
  });

  it("focusPane moves the active pane, closePanes clears them all", () => {
    let state = opened("t1");
    state = reducePanes(state, { type: "openPane", kind: "bot", ownerId: "B", threadId: "t2", loadId: "load-t2" });
    const focused = reducePanes(state, { type: "focusPane", threadId: "t1" });
    expect(focused.panes.activeId).toBe("t1");
    expect(reducePanes(focused, { type: "closePanes" }).panes).toEqual(EMPTY_PANES);
  });
});

describe("pane optimistic sends", () => {
  it("adds the optimistic message to the pane the send went to, not the main thread", () => {
    const bot = { ...initialState.bots[0], id: "B", threadId: "main", messages: [], tasks: [{ threadId: "main", title: "Main", createdAt: 1 }] } as AppState["bots"][number];
    const base = { ...initialState, bots: [bot], selectedId: "B" };
    const open = reducePanes({ ...base, panes: EMPTY_PANES }, { type: "openPane", kind: "bot", ownerId: "B", threadId: "t1", loadId: "l1" });
    const next = addPaneOptimistic(open, { type: "send", botId: "B", text: "hello", sendId: "s1", threadId: "t1" });
    expect(next.panes.panes[0]!.messages).toHaveLength(1);
    expect(next.panes.panes[0]!.messages[0]!.id).toBe("optimistic-s1");
    expect(next.bots[0]!.messages).toHaveLength(0);
  });

  it("removes the optimistic message once the server copy arrives", () => {
    const open = opened("t1");
    const sent = addPaneOptimistic(open, { type: "send", botId: "B", text: "hello", sendId: "s1", threadId: "t1" });
    const removed = removePaneOptimistic(sent, { type: "optimisticMessageRemoved", threadId: "t1", sendId: "s1" });
    expect(removed.panes.panes[0]!.messages).toHaveLength(0);
    expect(removed.panes.panes[0]!.activeLeafId).toBeNull();
  });
});

describe("messagesForSend", () => {
  const bot = { ...initialState.bots[0], id: "B", threadId: "main", messages: [text("b1")], tasks: [{ threadId: "main", title: "Main", createdAt: 1 }] } as AppState["bots"][number];
  const base = { ...initialState, bots: [bot], selectedId: "B" };

  it("prefers the fork panel's messages when the send went there", () => {
    const state = { ...base, forkPanel: { kind: "bot", ownerId: "B", threadId: "t1", messages: [text("f1")] } as AppState["forkPanel"] };
    expect(messagesForSend(state, "bot", "B", "t1")!.map((message) => message.id)).toEqual(["f1"]);
  });

  it("falls back to the pane's messages, then the bot's own", () => {
    const open = reducePanes({ ...base, panes: EMPTY_PANES }, { type: "openPane", kind: "bot", ownerId: "B", threadId: "t1", loadId: "l1" });
    const loaded = reducePanes(open, { type: "paneLoaded", threadId: "t1", loadId: "l1", messages: [text("p1")], activeLeafId: "p1" });
    expect(messagesForSend(loaded, "bot", "B", "t1")!.map((message) => message.id)).toEqual(["p1"]);
    expect(messagesForSend(loaded, "bot", "B", "main")!.map((message) => message.id)).toEqual(["b1"]);
    expect(messagesForSend(loaded, "bot", "B", "gone")).toBeUndefined();
  });
});

describe("reducePanesForMessage", () => {
  it("feeds a pane the same line the chat gets, and a patch never appends", () => {
    const open = opened("t1");
    const loaded = reducePanes(open, { type: "paneLoaded", threadId: "t1", loadId: "load-t1", messages: [text("m1")], activeLeafId: "m1" });
    const added = reducePanesForMessage(loaded, { type: "messageAdded", threadId: "t1", message: text("m2", "m1") });
    expect(added.panes.panes[0]!.messages.map((message) => message.id)).toEqual(["m1", "m2"]);
    const patched = reducePanesForMessage(added, { type: "messagePatched", threadId: "t1", message: text("m3") });
    expect(patched.panes.panes[0]!.messages.map((message) => message.id)).toEqual(["m1", "m2"]);
    const moved = reducePanesForMessage(patched, { type: "threadActive", threadId: "t1", activeLeafId: "m2" });
    expect(moved.panes.panes[0]!.activeLeafId).toBe("m2");
  });

  it("removes the optimistic line, and leaves a state with no pane untouched", () => {
    const open = opened("t1");
    const sent = addPaneOptimistic(open, { type: "send", botId: "B", text: "hello", sendId: "s1", threadId: "t1" });
    const removed = reducePanesForMessage(sent, { type: "optimisticMessageRemoved", threadId: "t1", sendId: "s1" });
    expect(removed.panes.panes[0]!.messages).toHaveLength(0);
    const empty = stateWith(EMPTY_PANES);
    expect(reducePanesForMessage(empty, { type: "messageAdded", threadId: "t9", message: text("m1") })).toBe(empty);
  });
});
