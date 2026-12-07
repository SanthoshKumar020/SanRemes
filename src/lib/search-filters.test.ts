import { describe, expect, it } from "vitest";

import { allSearchChats, DEFAULT_SEARCH_FILTERS, searchDateCutoff, searchServerParams } from "./search-filters";

const NOW = new Date(2026, 10, 30, 12, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;

describe("searchDateCutoff", () => {
  it("keeps today to midnight, and week/month to the matching span", () => {
    expect(searchDateCutoff("any", NOW)).toBe(0);
    expect(searchDateCutoff("today", NOW)).toBe(new Date(2026, 10, 30, 0, 0, 0).getTime());
    expect(searchDateCutoff("week", NOW)).toBe(NOW - 7 * 24 * HOUR);
    expect(searchDateCutoff("month", NOW)).toBe(NOW - 30 * 24 * HOUR);
  });
});

describe("searchServerParams", () => {
  it("sends nothing for the default filters", () => {
    expect(searchServerParams(DEFAULT_SEARCH_FILTERS, NOW)).toEqual({});
  });

  it("maps date and type filters to server params", () => {
    expect(searchServerParams({ ...DEFAULT_SEARCH_FILTERS, date: "week" }, NOW)).toEqual({ since: NOW - 7 * 24 * HOUR });
    expect(searchServerParams({ ...DEFAULT_SEARCH_FILTERS, type: "yours" }, NOW)).toEqual({ role: "user" });
    expect(searchServerParams({ ...DEFAULT_SEARCH_FILTERS, type: "replies" }, NOW)).toEqual({ role: "bot", kind: "text" });
    expect(searchServerParams({ ...DEFAULT_SEARCH_FILTERS, type: "activity" }, NOW)).toEqual({ kind: "activity" });
  });
});

describe("allSearchChats", () => {
  it("lists every bot and room once, by name", () => {
    expect(allSearchChats(
      [{ id: "bot-2", name: "Bo" }, { id: "bot-1", name: "Ada" }],
      [{ id: "g-1", name: "Room" }],
    )).toEqual([
      { id: "bot-1", name: "Ada" },
      { id: "bot-2", name: "Bo" },
      { id: "g-1", name: "Room" },
    ]);
  });
});
