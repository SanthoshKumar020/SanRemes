import { describe, expect, it } from "vitest";

import type { SearchHit } from "./search-hit";
import { DEFAULT_SEARCH_FILTERS, filterSearchHits, searchHitChats } from "./search-filters";

const NOW = new Date(2026, 10, 30, 12, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
const hit = (over: Partial<SearchHit> & { messageId: string }): SearchHit => ({
  name: "Ada", threadId: "t1", role: "bot", kind: "text", at: NOW, snippet: "hello", matchStart: 0, matchLength: 5,
  onActivePath: true, ...over,
} as unknown as SearchHit);
const hits = [
  hit({ messageId: "m1", botId: "bot-1", name: "Ada", at: NOW - HOUR }),
  hit({ messageId: "m2", botId: "bot-1", name: "Ada", role: "user", at: NOW - 2 * HOUR }),
  hit({ messageId: "m3", botId: "bot-2", name: "Bo", at: NOW - 3 * 24 * HOUR }),
  hit({ messageId: "m4", botId: "bot-2", name: "Bo", kind: "activity", at: NOW - 10 * 24 * HOUR }),
  hit({ messageId: "m5", groupId: "g-1", name: "Room", at: NOW - 40 * 24 * HOUR }),
];

describe("filterSearchHits", () => {
  it("passes everything through with the default filters", () => {
    expect(filterSearchHits(hits, DEFAULT_SEARCH_FILTERS, NOW)).toHaveLength(5);
  });

  it("narrows to one chat, yours, or bot replies", () => {
    expect(filterSearchHits(hits, { ...DEFAULT_SEARCH_FILTERS, chatId: "bot-1" }, NOW).map((entry) => entry.messageId)).toEqual(["m1", "m2"]);
    expect(filterSearchHits(hits, { ...DEFAULT_SEARCH_FILTERS, chatId: "g-1" }, NOW).map((entry) => entry.messageId)).toEqual(["m5"]);
    expect(filterSearchHits(hits, { ...DEFAULT_SEARCH_FILTERS, type: "yours" }, NOW).map((entry) => entry.messageId)).toEqual(["m2"]);
    expect(filterSearchHits(hits, { ...DEFAULT_SEARCH_FILTERS, type: "replies" }, NOW).map((entry) => entry.messageId)).toEqual(["m1", "m3", "m5"]);
    expect(filterSearchHits(hits, { ...DEFAULT_SEARCH_FILTERS, type: "activity" }, NOW).map((entry) => entry.messageId)).toEqual(["m4"]);
  });

  it("narrows by date: today, past week, past month", () => {
    expect(filterSearchHits(hits, { ...DEFAULT_SEARCH_FILTERS, date: "today" }, NOW).map((entry) => entry.messageId)).toEqual(["m1", "m2"]);
    expect(filterSearchHits(hits, { ...DEFAULT_SEARCH_FILTERS, date: "week" }, NOW).map((entry) => entry.messageId)).toEqual(["m1", "m2", "m3"]);
    expect(filterSearchHits(hits, { ...DEFAULT_SEARCH_FILTERS, date: "month" }, NOW).map((entry) => entry.messageId)).toEqual(["m1", "m2", "m3", "m4"]);
  });
});

describe("searchHitChats", () => {
  it("lists each chat once, by name", () => {
    expect(searchHitChats(hits)).toEqual([
      { id: "bot-1", name: "Ada" },
      { id: "bot-2", name: "Bo" },
      { id: "g-1", name: "Room" },
    ]);
  });
});
