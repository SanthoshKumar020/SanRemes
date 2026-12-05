import { describe, expect, it } from "vitest";

import { createPromptCard, drainCard, loadQueue, nextQueued, requeueCard, resolveTarget, saveQueue, type PromptCard, type QueueBot } from "./prompt-queue.ts";

const bots: QueueBot[] = [
  {
    id: "bot-1",
    name: "Atlas",
    threadId: "thread-main",
    tasks: [
      { threadId: "thread-main", title: "Main chat" },
      { threadId: "thread-2", title: "Launch plan", projectId: "proj-1" },
    ],
    projects: [{ id: "proj-1", name: "Launch" }],
  },
  {
    id: "bot-2",
    name: "Bee",
    threadId: "thread-bee",
    tasks: [{ threadId: "thread-bee", title: "Bee chat" }],
    projects: [],
  },
];

function card(overrides: Partial<PromptCard> = {}): PromptCard {
  return {
    id: "pq-1",
    prompt: "Draft the launch post",
    botId: "bot-1",
    mode: "new-session",
    threadId: null,
    projectId: null,
    profileId: null,
    status: "queued",
    createdAt: 1000,
    drainedAt: null,
    drainedTo: null,
    ...overrides,
  };
}

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => { data.clear(); },
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() { return data.size; },
  } as Storage;
}

describe("prompt-queue", () => {
  it("refuses a card with no prompt, no bot, or a missing target", () => {
    expect(createPromptCard({ prompt: "  ", botId: "bot-1", mode: "new-session" })).toBeNull();
    expect(createPromptCard({ prompt: "Hi", botId: " ", mode: "new-session" })).toBeNull();
    expect(createPromptCard({ prompt: "Hi", botId: "bot-1", mode: "existing-session" })).toBeNull();
    expect(createPromptCard({ prompt: "Hi", botId: "bot-1", mode: "project" })).toBeNull();
    expect(createPromptCard({ prompt: "Hi", botId: "bot-1", mode: "profile-session", threadId: "thread-bee" })).toBeNull();
  });

  it("resolves a new session to the bot with no thread", () => {
    expect(resolveTarget(card(), bots)).toEqual({ ok: true, botId: "bot-1", threadId: null, projectId: null, label: "New session with Atlas" });
  });

  it("resolves an existing session to its thread", () => {
    const resolved = resolveTarget(card({ mode: "existing-session", threadId: "thread-2" }), bots);
    expect(resolved).toEqual({ ok: true, botId: "bot-1", threadId: "thread-2", projectId: null, label: "Launch plan with Atlas" });
  });

  it("resolves a project to a new session in that project", () => {
    const resolved = resolveTarget(card({ mode: "project", projectId: "proj-1" }), bots);
    expect(resolved).toEqual({ ok: true, botId: "bot-1", threadId: null, projectId: "proj-1", label: "New session in Launch with Atlas" });
  });

  it("resolves a profile session across bots by thread id", () => {
    const resolved = resolveTarget(card({ mode: "profile-session", threadId: "thread-bee", profileId: "work" }), bots);
    expect(resolved).toEqual({ ok: true, botId: "bot-2", threadId: "thread-bee", projectId: null, label: "Bee chat in profile work" });
  });

  it("refuses a gone bot, session or project instead of falling back", () => {
    expect(resolveTarget(card({ botId: "bot-gone" }), bots)).toEqual({ ok: false, error: "That bot is gone." });
    expect(resolveTarget(card({ mode: "existing-session", threadId: "thread-gone" }), bots)).toEqual({ ok: false, error: "That session is gone." });
    expect(resolveTarget(card({ mode: "project", projectId: "proj-gone" }), bots)).toEqual({ ok: false, error: "That project is gone." });
    expect(resolveTarget(card({ mode: "profile-session", threadId: "thread-gone", profileId: "work" }), bots)).toEqual({ ok: false, error: "That profile session is gone." });
  });

  it("drains one card and records where it went, and requeues it", () => {
    const drained = drainCard(card(), "New session with Atlas", () => 5000);
    expect(drained).toMatchObject({ status: "drained", drainedAt: 5000, drainedTo: "New session with Atlas" });
    expect(drainCard(drained, "Elsewhere")).toBe(drained);
    expect(requeueCard(drained)).toMatchObject({ status: "queued", drainedAt: null, drainedTo: null });
  });

  it("picks the oldest queued card next", () => {
    const cards = [card({ id: "pq-2", createdAt: 2000 }), card({ id: "pq-1", createdAt: 1000 }), card({ id: "pq-3", createdAt: 3000, status: "drained" })];
    expect(nextQueued(cards)?.id).toBe("pq-1");
    expect(nextQueued(cards.map((one) => (one.status === "queued" ? drainCard(one, "x") : one)))).toBeNull();
  });

  it("round-trips the queue through storage and drops corrupt entries", () => {
    const storage = memoryStorage();
    saveQueue(storage, [card(), card({ id: "pq-2" })]);
    expect(loadQueue(storage).map((one) => one.id)).toEqual(["pq-1", "pq-2"]);
    storage.setItem("sanremes.promptQueue.v1", JSON.stringify([{ id: "pq-9" }, card({ id: "pq-3" })]));
    expect(loadQueue(storage).map((one) => one.id)).toEqual(["pq-3"]);
    storage.setItem("sanremes.promptQueue.v1", "not json");
    expect(loadQueue(storage)).toEqual([]);
  });
});
