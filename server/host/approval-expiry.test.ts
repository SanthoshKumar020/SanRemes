import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { OptionCardData } from "../../shared/wire.ts";
import type { Message } from "../store.ts";
import {
  APPROVAL_TTL_MS,
  createApprovalExpiry,
  expiredCardsInThread,
  pendingCardsInThread,
  type ApprovalExpiryStore,
} from "./approval-expiry.ts";

const card = (fields: Partial<OptionCardData> = {}): OptionCardData => ({
  title: "Approval needed", subtitle: "run ls", options: ["Allow", "Deny"],
  requestId: "req-1", requestType: "permission", tool: "Bash", ...fields,
});

const message = (id: string, cardData: OptionCardData, extra: Partial<Message> = {}): Message => ({
  id, at: 1_000, role: "bot", kind: "options", card: cardData, ...extra,
});

function fakeStore(messages: Message[]): ApprovalExpiryStore {
  const byThread = new Map<string, Message[]>([["thread-1", messages]]);
  return {
    bots: [{ threadId: "thread-1" }],
    groups: [],
    bot: (id: string) => (id === "bot-1" ? { name: "Bot" } : undefined),
    messagesFor: (threadId: string) => byThread.get(threadId) ?? [],
    patchMessage: (threadId: string, messageId: string, patch: { card: OptionCardData }) => {
      const found = (byThread.get(threadId) ?? []).find((candidate) => candidate.id === messageId);
      if (found) found.card = patch.card;
    },
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("expiredCardsInThread", () => {
  it("expires only unanswered approval cards past their TTL", () => {
    const messages = [
      message("m1", card({ expiresAt: 1_000 })),
      message("m2", card({ requestId: "req-2", expiresAt: 2_000 })),
      message("m3", card({ requestId: "req-3" })),
      message("m4", card({ requestId: "req-4", expiresAt: 1_000, answered: "allow" })),
      message("m5", card({ requestId: "req-5", expiresAt: 1_000, dismissed: true })),
      message("m6", card({ requestId: "req-6", expiresAt: 1_000, expired: true })),
    ];
    const expired = expiredCardsInThread("thread-1", messages, 1_000);
    expect(expired.map((row) => row.messageId)).toEqual(["m1"]);
    expect(expired[0]?.reason).toBe("ttl");
    expect(expiredCardsInThread("thread-1", messages, 999)).toEqual([]);
  });

  it("sets the TTL to 10 minutes", () => {
    expect(APPROVAL_TTL_MS).toBe(10 * 60_000);
  });
});

describe("pendingCardsInThread", () => {
  it("cancels live approval cards but never an answered one, a question, or a review", () => {
    const messages = [
      message("m1", card()),
      message("m2", card({ requestId: "req-2", requestType: "question", tool: undefined, options: [] })),
      message("m3", card({ requestId: "req-3", answered: "allow" })),
      message("m4", card({ requestId: "req-4", requestType: "question", tool: undefined, options: [],
        questionRequest: { version: 1, questions: [{ question: "Which?", options: [] }] } })),
      message("m5", card({ requestId: "req-5", skillRequest: {
        version: 1, requestId: "req-5", botId: "bot-1", threadId: "thread-1", stagedId: "staged-1",
        action: "create", name: "Skill", gist: "A skill", warnings: [], createdAt: 1_000,
      } })),
      message("m6", card({ requestId: undefined })),
    ];
    const pending = pendingCardsInThread("thread-1", messages);
    expect(pending.map((row) => row.messageId)).toEqual(["m1"]);
    expect(pending.every((row) => row.reason === "restart")).toBe(true);
  });
});

describe("createApprovalExpiry", () => {
  it("sweeps expired cards, marks them expired, and logs the decision", () => {
    const store = fakeStore([
      message("m1", card({ expiresAt: 1_000 })),
      message("m2", card({ requestId: "req-2", expiresAt: 9_999 })),
    ]);
    const recorded: unknown[] = [];
    const host = createApprovalExpiry({ store, record: (row) => { recorded.push(row); }, now: () => 1_000 });
    expect(host.sweep()).toBe(1);
    expect(store.messagesFor("thread-1")[0]?.card?.expired).toBe(true);
    expect(store.messagesFor("thread-1")[1]?.card?.expired).toBeUndefined();
    expect(recorded).toEqual([{
      threadId: "thread-1", requestId: "req-1", botId: undefined, botName: undefined,
      tool: "Bash", summary: "run ls", decision: "card-expired", source: "expiry", rule: "ttl",
    }]);
    expect(host.sweep()).toBe(0);
  });

  it("cancels pending cards on restart and leaves answered cards answered", () => {
    const store = fakeStore([
      message("m1", card(), { from: { botId: "bot-1", name: "Bot", color: "red" } }),
      message("m2", card({ requestId: "req-2", answered: "deny" })),
      message("m3", card({ requestId: "req-3", requestType: "question", tool: undefined, options: [],
        questionRequest: { version: 1, questions: [{ question: "Which?", options: [] }] } })),
    ]);
    const recorded: unknown[] = [];
    const host = createApprovalExpiry({ store, record: (row) => { recorded.push(row); } });
    expect(host.cancelOnRestart()).toBe(1);
    expect(store.messagesFor("thread-1")[0]?.card?.expired).toBe(true);
    expect(store.messagesFor("thread-1")[1]?.card?.answered).toBe("deny");
    expect(store.messagesFor("thread-1")[1]?.card?.expired).toBeUndefined();
    expect(store.messagesFor("thread-1")[2]?.card?.expired).toBeUndefined();
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ decision: "card-expired", source: "expiry", rule: "restart", botName: "Bot" });
    expect(host.cancelOnRestart()).toBe(0);
  });

  it("runs the sweep on its interval until stopped", () => {
    const store = fakeStore([
      message("m1", card({ expiresAt: 1_000 })),
      message("m2", card({ requestId: "req-2", expiresAt: 2_000 })),
    ]);
    let at = 500;
    const host = createApprovalExpiry({ store, record: () => {}, now: () => at });
    host.start();
    vi.advanceTimersByTime(60_000);
    expect(store.messagesFor("thread-1")[0]?.card?.expired).toBeUndefined();
    at = 1_000;
    vi.advanceTimersByTime(60_000);
    expect(store.messagesFor("thread-1")[0]?.card?.expired).toBe(true);
    expect(store.messagesFor("thread-1")[1]?.card?.expired).toBeUndefined();
    host.stop();
    at = 3_000;
    vi.advanceTimersByTime(120_000);
    expect(store.messagesFor("thread-1")[1]?.card?.expired).toBeUndefined();
  });
});
