import { describe, expect, it } from "vitest";

import { RECENT_BOTS_LIMIT, recentReadyBotIds, recentReadyBots, recordReadyBotViewed } from "./recent-bots";

function memoryStore(entries: string | null = null) {
  let value = entries;
  return {
    getItem: () => value,
    setItem: (_key: string, next: string) => { value = next; },
    removeItem: () => { value = null; },
    read: () => value,
  };
}

describe("recent ready bots", () => {
  it("starts empty and records views newest first", () => {
    const storage = memoryStore();
    expect(recentReadyBots(storage)).toEqual([]);
    recordReadyBotViewed("plant-care", 1000, storage);
    recordReadyBotViewed("travel", 2000, storage);
    expect(recentReadyBotIds(storage)).toEqual(["travel", "plant-care"]);
    expect(recentReadyBots(storage)).toEqual([{ id: "travel", at: 2000 }, { id: "plant-care", at: 1000 }]);
  });

  it("moves a re-viewed bot to the front instead of duplicating it", () => {
    const storage = memoryStore();
    recordReadyBotViewed("plant-care", 1000, storage);
    recordReadyBotViewed("travel", 2000, storage);
    recordReadyBotViewed("plant-care", 3000, storage);
    expect(recentReadyBotIds(storage)).toEqual(["plant-care", "travel"]);
  });

  it("keeps at most eight", () => {
    const storage = memoryStore();
    const ids = ["assistant", "inbox", "research", "coder", "community", "social", "ops", "writer", "editor", "checker"];
    ids.forEach((id, index) => recordReadyBotViewed(id, 1000 + index, storage));
    expect(recentReadyBotIds(storage)).toHaveLength(RECENT_BOTS_LIMIT);
    expect(recentReadyBotIds(storage)).toEqual(["checker", "editor", "writer", "ops", "social", "community", "coder", "research"]);
  });

  it("drops ids that are no longer in the catalog, and survives unreadable storage", () => {
    const storage = memoryStore(JSON.stringify([{ id: "gone-bot", at: 1 }, { id: "plant-care", at: 2 }]));
    expect(recentReadyBotIds(storage)).toEqual(["plant-care"]);
    expect(recentReadyBotIds(memoryStore("not json"))).toEqual([]);
    expect(recentReadyBotIds(null)).toEqual([]);
    const throwing = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); }, removeItem: () => {} };
    expect(() => recordReadyBotViewed("plant-care", 1, throwing)).not.toThrow();
    expect(recentReadyBotIds(throwing)).toEqual([]);
  });

  it("ignores a view of a bot that does not exist", () => {
    const storage = memoryStore();
    recordReadyBotViewed("no-such-bot", 1000, storage);
    expect(storage.read()).toBeNull();
  });
});
