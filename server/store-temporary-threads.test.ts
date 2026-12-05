import { readFileSync, rmSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

import { DATA_DIR } from "./config.ts";
import type { ModelSelection } from "./contracts.ts";
import { BOTS_FILE } from "./registry-store.ts";
import { isTemporaryThread, __resetTemporaryThreadsForTests } from "./temporary-threads.ts";
import { skipMemoryForThread } from "./incognito-threads.ts";
import { Store } from "./store.ts";

const selection = (): ModelSelection => ({ instanceId: "claude", model: "claude-sonnet-5" });
const savedBots = () => JSON.parse(readFileSync(BOTS_FILE, "utf8")) as Array<{ id: string; tasks?: Array<{ threadId: string }> }>;

describe("temporary threads are never persisted", () => {
  beforeEach(() => {
    rmSync(DATA_DIR, { recursive: true, force: true });
    __resetTemporaryThreadsForTests();
  });

  it("chats live in memory, write no memory, and vanish on a fresh load", () => {
    const store = new Store(selection);
    const bot = store.createBot({ name: "Scout" }, { seedMessages: false });
    const temp = store.createTask(bot.id, "Throwaway", true, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, true)!;
    const kept = store.createTask(bot.id, "Keep me", true)!;

    expect(isTemporaryThread(temp.threadId)).toBe(true);
    expect(skipMemoryForThread(temp.threadId)).toBe(true);
    expect(skipMemoryForThread(kept.threadId)).toBe(false);

    store.appendMessage(temp.threadId, { role: "user", kind: "text", text: "a secret" });
    store.appendMessage(kept.threadId, { role: "user", kind: "text", text: "a keeper" });
    expect(store.messagesFor(temp.threadId)).toHaveLength(1);
    expect(store.messagesFor(kept.threadId)).toHaveLength(1);

    // The task record never reaches bots.json.
    const saved = savedBots().find((savedBot) => savedBot.id === bot.id)!;
    expect(saved.tasks?.map((task) => task.threadId)).toContain(kept.threadId);
    expect(saved.tasks?.map((task) => task.threadId)).not.toContain(temp.threadId);

    // A fresh load — the restart — has no temporary thread and no trace of its words.
    const reloaded = new Store(selection);
    const reloadedBot = reloaded.bot(bot.id)!;
    expect(reloadedBot.tasks?.map((task) => task.threadId)).toContain(kept.threadId);
    expect(reloadedBot.tasks?.map((task) => task.threadId)).not.toContain(temp.threadId);
    expect(reloaded.messagesFor(kept.threadId).map((message) => message.text)).toEqual(["a keeper"]);
    expect(reloaded.messagesFor(temp.threadId)).toEqual([]);
  });

  it("deleting a temporary thread clears its mark", () => {
    const store = new Store(selection);
    const bot = store.createBot({ name: "Scout" }, { seedMessages: false });
    const temp = store.createTask(bot.id, "Throwaway", true, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, true)!;
    expect(isTemporaryThread(temp.threadId)).toBe(true);
    store.deleteTask(bot.id, temp.threadId);
    expect(isTemporaryThread(temp.threadId)).toBe(false);
  });
});
