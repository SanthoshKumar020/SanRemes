import { useEffect, useState } from "react";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import { shelfEntries, type ShelfEntry } from "./results-shelf";
import { tableCsv } from "./table-data";
import type { Bot, Group } from "@/state/store";

/** Every result across chats, newest first: the shelf's ten are its head, the library is the whole list. */
export function libraryEntries(
  bots: readonly Bot[],
  groups: readonly Group[],
  firstWin?: { templateId: string | null; resultMessageId: string | null },
): ShelfEntry[] {
  return shelfEntries(bots, groups, firstWin, Number.POSITIVE_INFINITY);
}

/** The library, narrowed by title, bot or kind. */
export function searchLibraryEntries(entries: readonly ShelfEntry[], query: string): ShelfEntry[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [...entries];
  return entries.filter((entry) =>
    [entry.title, entry.detail, entry.kind].some((field) => field.toLocaleLowerCase().includes(needle)),
  );
}

const PINS_KEY = "sanremes.resultsLibrary.pins.v1";

const listeners = new Set<() => void>();
function notify(): void {
  for (const listener of listeners) listener();
}

/** The pinned result ids, live: pinning or unpinning anywhere refreshes every list. */
export function usePinnedLibraryEntries(): ReadonlySet<string> {
  const [pins, setPins] = useState<ReadonlySet<string>>(() => listPinnedLibraryEntries());
  useEffect(() => onPinnedLibraryEntriesChanged(() => setPins(listPinnedLibraryEntries())), []);
  return pins;
}

export function onPinnedLibraryEntriesChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function listPinnedLibraryEntries(): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PINS_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((entry): entry is string => typeof entry === "string"));
  } catch {
    return new Set();
  }
}

export function pinLibraryEntry(id: string): void {
  const pins = listPinnedLibraryEntries();
  pins.add(id);
  localStorage.setItem(PINS_KEY, JSON.stringify([...pins]));
  notify();
}

export function unpinLibraryEntry(id: string): void {
  const pins = listPinnedLibraryEntries();
  pins.delete(id);
  localStorage.setItem(PINS_KEY, JSON.stringify([...pins]));
  notify();
}

/** Pinned results first, each group newest first. */
export function sortLibraryEntries(entries: readonly ShelfEntry[], pins: ReadonlySet<string>): ShelfEntry[] {
  return [...entries].sort((a, b) => Number(pins.has(b.id)) - Number(pins.has(a.id)) || b.at - a.at);
}

/** The library as a spreadsheet: one row per result, readable in Excel. */
export function libraryEntriesToCsv(entries: readonly ShelfEntry[]): string {
  return tableCsv(
    ["Title", "Kind", "Bot", "Date"],
    entries.map((entry) => [entry.title, entry.kind, entry.detail, new Date(entry.at).toISOString()]),
  );
}

/** The library as a PDF: one line per result, newest first. */
export async function libraryEntriesToPdf(entries: readonly ShelfEntry[]): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const titleFont = await document.embedFont(StandardFonts.HelveticaBold);
  let page = document.addPage();
  let y = page.getHeight() - 48;
  page.drawText("Results library", { x: 48, y, size: 16, font: titleFont, color: rgb(0, 0, 0) });
  y -= 28;
  for (const entry of entries) {
    if (y < 64) {
      page = document.addPage();
      y = page.getHeight() - 48;
    }
    const line = `${entry.title} — ${entry.kind} — ${entry.detail} — ${new Date(entry.at).toISOString().slice(0, 10)}`;
    page.drawText(line.slice(0, 120), { x: 48, y, size: 10, font, color: rgb(0, 0, 0) });
    y -= 16;
  }
  return document.save();
}
