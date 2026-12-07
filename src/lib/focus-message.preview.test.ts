import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Action, AppState, Bot, Message } from "@/state/store";

const fixture = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/state/store", async (original) => ({
  ...await original<typeof import("@/state/store")>(),
  api: (...args: unknown[]) => fixture.api(...args),
}));

const { landOnSearchHit, previewSearchHit } = await import("./focus-message");

const message = (n: number): Message => ({ id: `m${n}`, role: "bot", kind: "text", text: `message ${n}`, at: n });
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => message(from + index));
const bot = { id: "scout", name: "Scout", threadId: "t", tasks: [], messages: range(400, 600), hasMore: true } as unknown as Bot;
const hit = {
  name: "Scout", role: "bot" as const, kind: "text", at: 50, snippet: "message 50", matchStart: 0, matchLength: 7,
  onActivePath: false, messageId: "m50",
};

let actions: Action[];
const dispatch = (action: Action) => { actions.push(action); };
const state = { bots: [bot], groups: [], transcriptGeneration: { t: 3 } } as unknown as AppState;

beforeEach(() => {
  actions = [];
  fixture.api.mockReset();
});

describe("previewing a search hit", () => {
  it("reads the window around the hit and changes nothing", async () => {
    fixture.api.mockResolvedValue({ messages: range(40, 61), hasMore: true, activeLeafId: "m600" });
    const preview = await previewSearchHit({ ...hit, botId: "scout", threadId: "t" });
    expect(preview.messages.map((message) => message.id)).toEqual(range(40, 61).map((message) => message.id));
    expect(preview.activeLeafId).toBe("m600");
    expect(fixture.api).toHaveBeenCalledExactlyOnceWith("/api/threads/t/messages?around=m50&limit=21");
    expect(actions).toEqual([]);
  });

  it("never posts to the active branch, even for a hit off the active path", async () => {
    fixture.api.mockResolvedValue({ messages: range(40, 61), hasMore: false });
    await previewSearchHit({ ...hit, botId: "scout", threadId: "t" });
    expect(fixture.api.mock.calls.flat().join(" ")).not.toContain("active-branch");
  });
});

describe("landing on a search hit off the active path", () => {
  it("still switches the branch, but only as the explicit continue action", async () => {
    fixture.api.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (options?.method === "POST" && path.includes("active-branch")) return { activeLeafId: "m50" };
      return { messages: range(40, 61), hasMore: true, activeLeafId: "m600" };
    });
    await landOnSearchHit({ ...hit, botId: "scout", threadId: "t" }, state, dispatch, true);
    expect(fixture.api).toHaveBeenCalledWith(
      "/api/bots/scout/active-branch",
      expect.objectContaining({ method: "POST" }),
    );
    expect(actions).toContainEqual({ type: "threadActive", threadId: "t", activeLeafId: "m50" });
    expect(actions.map((action) => action.type)).toContain("focusMessage");
  });
});
