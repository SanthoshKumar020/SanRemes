import type { MemoryDoc } from "@/lib/memory";
import { panelMemoryNotes, type PanelMemoryNote } from "../bot-panel/memory-notes";

/** One note of a bot's shared memory, with the bot and file it came from, so the browser can search it and open
 * its source. */
export interface MemoryEntry extends PanelMemoryNote {
  botId: string;
  botName: string;
}

/** The notes of a bot's memory files: its index first, then its topic files. */
export function memoryEntries(botId: string, botName: string, docs: readonly MemoryDoc[]): MemoryEntry[] {
  return panelMemoryNotes(docs).map((note) => ({ ...note, botId, botName }));
}

/** The short name of a memory file for a result row: its topic, without the folder and extension. */
export function memorySourceLabel(path: string): string {
  return path === "MEMORY.md" ? path : path.replace(/^memory\//, "").replace(/\.md$/, "");
}

/** Entries whose note, source file or bot name hold every word of the query; an empty query matches everything. */
export function searchMemoryEntries(entries: readonly MemoryEntry[], query: string): MemoryEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...entries];
  return entries.filter((entry) => {
    const haystack = `${entry.text} ${memorySourceLabel(entry.path)} ${entry.botName}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** How many notes each bot holds, most first, for the filter row. */
export function memoryCounts(entries: readonly MemoryEntry[]): Array<{ botId: string; botName: string; count: number }> {
  const byBot = new Map<string, { botId: string; botName: string; count: number }>();
  for (const entry of entries) {
    const found = byBot.get(entry.botId) ?? { botId: entry.botId, botName: entry.botName, count: 0 };
    found.count += 1;
    byBot.set(entry.botId, found);
  }
  return [...byBot.values()].sort((a, b) => b.count - a.count || a.botName.localeCompare(b.botName));
}
