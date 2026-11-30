// @vitest-environment happy-dom
import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it } from "vitest";

import type { Bot, Group, Message } from "@/state/store";
import {
  libraryEntries,
  libraryEntriesToCsv,
  libraryEntriesToPdf,
  listPinnedLibraryEntries,
  pinLibraryEntry,
  searchLibraryEntries,
  sortLibraryEntries,
  unpinLibraryEntry,
} from "./results-library";

const message = (over: Partial<Message> & { id: string }): Message => ({
  role: "bot", kind: "text", at: 1, ...over,
} as unknown as Message);
const bot = (messages: Message[]): Bot => ({ id: "bot-1", threadId: "t1", name: "Ada", messages } as unknown as Bot);
const group = (messages: Message[]): Group => ({ id: "g-1", threadId: "tg", name: "Room", messages } as unknown as Group);

const TABLE_TEXT = "Here is the tidy table:\n\n| order_id | product |\n| --- | --- |\n| 1001 | Wireless Mouse |";

const bots = [bot([
  message({ id: "m1", at: 1, text: TABLE_TEXT }),
  message({ id: "m2", at: 2, dataResult: { botId: "bot-1", cardId: "c1", title: "Sales by product", kind: "table" } }),
  message({ id: "m3", at: 3, attachments: [{ kind: "file", path: "/files/report.pdf", mime: "application/pdf", name: "report.pdf" }] }),
])];
const groups = [group([message({ id: "m4", at: 4, text: TABLE_TEXT })])];

beforeEach(() => {
  localStorage.clear();
});

describe("libraryEntries", () => {
  it("lists every result across bots and rooms, newest first", () => {
    const entries = libraryEntries(bots, groups);
    expect(entries).toHaveLength(4);
    expect(entries.map((entry) => entry.title)).toEqual(["Here is the tidy table:", "report.pdf", "Sales by product", "Here is the tidy table:"]);
  });

  it("is not capped at the shelf's ten", () => {
    const many = Array.from({ length: 12 }, (_, index) => message({ id: `m${index}`, at: index + 1, text: TABLE_TEXT }));
    expect(libraryEntries([bot(many)], [])).toHaveLength(12);
  });
});

describe("searchLibraryEntries", () => {
  it("matches title, bot and kind, and returns everything on an empty query", () => {
    const entries = libraryEntries(bots, groups);
    expect(searchLibraryEntries(entries, "")).toHaveLength(4);
    expect(searchLibraryEntries(entries, "sales")).toHaveLength(1);
    expect(searchLibraryEntries(entries, "ada")).toHaveLength(3);
    expect(searchLibraryEntries(entries, "FILE")).toHaveLength(1);
    expect(searchLibraryEntries(entries, "nothing here")).toHaveLength(0);
  });
});

describe("pins", () => {
  it("pins an entry first and unpins it back", () => {
    const entries = libraryEntries(bots, groups);
    pinLibraryEntry(entries[3]!.id);
    expect(listPinnedLibraryEntries().has(entries[3]!.id)).toBe(true);
    expect(sortLibraryEntries(entries, listPinnedLibraryEntries())[0]?.id).toBe(entries[3]!.id);
    unpinLibraryEntry(entries[3]!.id);
    expect(listPinnedLibraryEntries().size).toBe(0);
    expect(sortLibraryEntries(entries, listPinnedLibraryEntries())[0]?.id).toBe(entries[0]!.id);
  });

  it("ignores stored junk", () => {
    localStorage.setItem("sanremes.resultsLibrary.pins.v1", JSON.stringify([{ id: "junk" }, 42, null]));
    expect(listPinnedLibraryEntries().size).toBe(0);
  });
});

describe("export", () => {
  it("exports the library as CSV with one row per result", () => {
    const csv = libraryEntriesToCsv(libraryEntries(bots, groups));
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("Title,Kind,Bot,Date");
    expect(lines).toHaveLength(5);
    expect(lines[2]).toContain("report.pdf");
    expect(lines[2]).toContain("file");
  });

  it("exports the library as a PDF with one page", async () => {
    const entries = libraryEntries(bots, groups);
    const bytes = await libraryEntriesToPdf(entries);
    expect(bytes.slice(0, 5)).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]));
    expect(bytes.length).toBeGreaterThan(500);
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBe(1);
  });
});
