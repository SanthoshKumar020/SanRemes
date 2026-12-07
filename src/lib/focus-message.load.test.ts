import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Action, AppState, Bot, Group, Message } from "@/state/store";

const fixture = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/state/store", async (original) => ({
  ...await original<typeof import("@/state/store")>(),
  api: (...args: unknown[]) => fixture.api(...args),
}));

const { landOnSearchHit } = await import("./focus-message");

const message = (n: number): Message => ({ id: `m${n}`, role: "bot", kind: "text", text: `message ${n}`, at: n });
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => message(from + index));
const bot = { id: "scout", name: "Scout", threadId: "t", tasks: [], messages: range(400, 600), hasMore: true } as unknown as Bot;
const group = { id: "room", name: "Room", threadId: "rt", memberIds: [], messages: range(400, 600), hasMore: true } as unknown as Group;
const hit = { name: "Scout", role: "bot" as const, kind: "text", at: 50, snippet: "message 50", matchStart: 0, matchLength: 7, onActivePath: true, messageId: "m50" };
const windowAround = (id: string) => {
  const n = Number(id.slice(1));
  return { messages: range(n - 20, n + 21), hasMore: true, activeLeafId: null };
};

let actions: Action[];
const dispatch = (action: Action) => { actions.push(action); };
const state = { bots: [bot], groups: [group], transcriptGeneration: { t: 3, rt: 5 } } as unknown as AppState;

beforeEach(() => {
  actions = [];
  fixture.api.mockReset();
  fixture.api.mockImplementation(async (path: string) => windowAround(new URL(path, "http://x").searchParams.get("around")!));
});

describe("landing on a search hit older than the loaded page", () => {
  it("fetches one window around the hit, merges it, then focuses it", async () => {
    await landOnSearchHit({ ...hit, botId: "scout", threadId: "t" }, state, dispatch, true);
    expect(fixture.api.mock.calls.map(([path]) => path)).toEqual([
      "/api/threads/t/messages?around=m50&limit=41",
    ]);
    expect(actions.map((action) => action.type)).toEqual(["select", "olderMessages", "focusMessage"]);
    expect(actions[1]).toEqual({ type: "olderMessages", threadId: "t", generation: 3, before: "m400", messages: range(30, 71), hasMore: true });
  });

  it("does the same in the room's open thread", async () => {
    await landOnSearchHit({ ...hit, groupId: "room", threadId: "rt" }, state, dispatch, true);
    expect(actions[1]).toMatchObject({ type: "olderMessages", threadId: "rt", generation: 5, hasMore: true });
    expect(actions[2]).toMatchObject({ type: "focusMessage", threadId: "rt", messageId: "m50" });
  });

  it("asks for nothing when the hit is already loaded", async () => {
    await landOnSearchHit({ ...hit, botId: "scout", threadId: "t", messageId: "m450" }, state, dispatch, true);
    expect(fixture.api).not.toHaveBeenCalled();
    expect(actions.map((action) => action.type)).toEqual(["select", "focusMessage"]);
  });

  it("keeps the search when the window request fails, and focuses nothing", async () => {
    fixture.api.mockRejectedValue(new Error("down"));
    await expect(landOnSearchHit({ ...hit, botId: "scout", threadId: "t" }, state, dispatch, true)).rejects.toThrow("down");
    expect(actions.map((action) => action.type)).toEqual(["select"]);
  });

  it("keeps the search when the window comes back without the hit", async () => {
    fixture.api.mockResolvedValue({ messages: range(100, 141), hasMore: true, activeLeafId: null });
    await expect(landOnSearchHit({ ...hit, botId: "scout", threadId: "t" }, state, dispatch, true)).rejects.toThrow();
    expect(actions.map((action) => action.type)).toEqual(["select", "olderMessages"]);
  });
});
