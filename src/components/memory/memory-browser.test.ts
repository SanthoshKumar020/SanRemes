import { describe, expect, it } from "vitest";

import { memoryCounts, memoryEntries, memorySourceLabel, searchMemoryEntries, type MemoryEntry } from "./memory-browser";

const docs = [
  { path: "MEMORY.md", text: "- Prefers short replies.\n- Allergic to peanuts.\n", hash: "h1", exists: true },
  { path: "memory/travel.md", text: "# Travel\n- Wants a window seat.\n", hash: "h2", exists: true },
];
const entries = memoryEntries("scout", "Scout", docs);

describe("memoryEntries", () => {
  it("turns a bot's memory files into notes with their source", () => {
    expect(entries).toEqual([
      { path: "MEMORY.md", line: 0, text: "Prefers short replies.", botId: "scout", botName: "Scout" },
      { path: "MEMORY.md", line: 1, text: "Allergic to peanuts.", botId: "scout", botName: "Scout" },
      { path: "memory/travel.md", line: 1, text: "Wants a window seat.", botId: "scout", botName: "Scout" },
    ]);
  });
});

describe("memorySourceLabel", () => {
  it("shortens a topic file and leaves the index alone", () => {
    expect(memorySourceLabel("MEMORY.md")).toBe("MEMORY.md");
    expect(memorySourceLabel("memory/travel.md")).toBe("travel");
  });
});

describe("searchMemoryEntries", () => {
  it("matches every word across the note, its file and its bot", () => {
    expect(searchMemoryEntries(entries, "")).toEqual(entries);
    expect(searchMemoryEntries(entries, "window seat")).toEqual([entries[2]!]);
    expect(searchMemoryEntries(entries, "TRAVEL")).toEqual([entries[2]!]);
    expect(searchMemoryEntries(entries, "scout peanuts")).toEqual([entries[1]!]);
    expect(searchMemoryEntries(entries, "peanuts window")).toEqual([]);
  });
});

describe("memoryCounts", () => {
  it("counts notes per bot, most first", () => {
    const mixed: MemoryEntry[] = [...entries, ...memoryEntries("chief", "Chief", [{ path: "MEMORY.md", text: "- One thing.\n", hash: "h3", exists: true }])];
    expect(memoryCounts(mixed)).toEqual([
      { botId: "scout", botName: "Scout", count: 3 },
      { botId: "chief", botName: "Chief", count: 1 },
    ]);
  });
});
