import { describe, expect, it } from "vitest";

import type { Bot, Group, Message } from "@/state/store";
import { csvSourceAttachment, markdownTableToTextTable, mergeServerEntries, shelfDownload, shelfEntries, tableToCsv, type ShelfEntry } from "./results-shelf";

const message = (over: Partial<Message> & { id: string }): Message => ({
  role: "bot", kind: "text", at: 1, ...over,
} as unknown as Message);
const bot = (messages: Message[]): Bot => ({ id: "bot-1", threadId: "t1", name: "Ada", messages } as unknown as Bot);
const group = (messages: Message[]): Group => ({ id: "g-1", threadId: "tg", name: "Room", messages } as unknown as Group);

const TABLE_TEXT = "Here is the tidy table:\n\n| order_id | product |\n| --- | --- |\n| 1001 | Wireless Mouse |\n| 1002 | Keyboard, \"pro\" |";

describe("tableToCsv", () => {
  it("turns a markdown table into CSV, quoting cells that need it", () => {
    expect(tableToCsv(TABLE_TEXT)).toBe("order_id,product\n1001,Wireless Mouse\n1002,\"Keyboard, \"\"pro\"\"\"");
  });

  it("returns nothing without a table", () => {
    expect(tableToCsv("Just a reply, no table here.")).toBe("");
  });

  it("prefixes formula cells with a single quote and keeps real numbers bare", () => {
    expect(tableToCsv("| item | value |\n| --- | --- |\n| =2+2 | -12.50 |\n| @x | +5 |\n| -foo | =HYPERLINK(\"https://example.com\",\"x\") |")).toBe(
      "item,value\n'=2+2,-12.50\n'@x,+5\n'-foo,\"'=HYPERLINK(\"\"https://example.com\"\",\"\"x\"\")\"",
    );
  });

  it("takes the first table only when a message carries two", () => {
    expect(tableToCsv("| a | b |\n| --- | --- |\n| 1 | 2 |\n\n| c | d |\n| --- | --- |\n| 3 | 4 |")).toBe("a,b\n1,2");
  });

  it("keeps an escaped pipe inside its cell", () => {
    expect(tableToCsv("| item | qty |\n| --- | --- |\n| a \\| b | 1 |")).toBe("item,qty\na | b,1");
  });

  it("drops a single-dash separator row instead of emitting it as data", () => {
    expect(tableToCsv("| a | b |\n|-|-|\n| 1 | 2 |")).toBe("a,b\n1,2");
  });
});

describe("markdownTableToTextTable", () => {
  it("reads the first markdown table as headers and rows", () => {
    expect(markdownTableToTextTable(TABLE_TEXT)).toEqual({
      headers: ["order_id", "product"],
      rows: [["1001", "Wireless Mouse"], ["1002", "Keyboard, \"pro\""]],
    });
  });

  it("returns null without a table", () => {
    expect(markdownTableToTextTable("Just a reply, no table here.")).toBeNull();
  });

  it("keeps an escaped pipe inside its cell", () => {
    expect(markdownTableToTextTable("| item | qty |\n| --- | --- |\n| a \\| b | 1 |")).toEqual({
      headers: ["item", "qty"],
      rows: [["a | b", "1"]],
    });
  });
});

describe("csvSourceAttachment", () => {
  const csv = (id: string, at: number, name: string) => message({
    id, role: "user", at,
    attachments: [{ kind: "file", path: `/files/${name}`, mime: "text/csv", name }],
  });
  it("finds the CSV the person sent before the result", () => {
    expect(csvSourceAttachment([
      csv("m1", 1, "sales.csv"),
      message({ id: "m2", at: 2, text: TABLE_TEXT }),
    ], "m2")).toEqual({ path: "/files/sales.csv", name: "sales.csv", delimiter: ",", messageId: "m1" });
  });

  it("ignores files sent after the result, and files that are not tables", () => {
    expect(csvSourceAttachment([
      message({ id: "m1", at: 1, text: TABLE_TEXT }),
      csv("m2", 2, "later.csv"),
      message({
        id: "m3", role: "user", at: 3,
        attachments: [{ kind: "file", path: "/files/report.pdf", mime: "application/pdf", name: "report.pdf" }],
      }),
    ], "m1")).toBeNull();
  });

  it("takes the first CSV when several were sent, and a TSV by its own delimiter", () => {
    expect(csvSourceAttachment([
      csv("m1", 1, "first.csv"),
      message({
        id: "m2", role: "user", at: 2,
        attachments: [{ kind: "file", path: "/files/second.tsv", mime: "text/tab-separated-values", name: "second.tsv" }],
      }),
      message({ id: "m3", at: 3, text: TABLE_TEXT }),
    ], "m3")).toEqual({ path: "/files/first.csv", name: "first.csv", delimiter: ",", messageId: "m1" });
    expect(csvSourceAttachment([
      message({
        id: "m1", role: "user", at: 1,
        attachments: [{ kind: "file", path: "/files/second.tsv", mime: "text/tab-separated-values", name: "second.tsv" }],
      }),
      message({ id: "m2", at: 2, text: TABLE_TEXT }),
    ], "m2")).toEqual({ path: "/files/second.tsv", name: "second.tsv", delimiter: "\t", messageId: "m1" });
  });
});

describe("shelfEntries", () => {
  it("keeps only bot replies that carry a result, newest first", () => {
    const entries = shelfEntries([
      bot([
        message({ id: "m1", at: 1, text: "A plain reply with no result." }),
        message({ id: "m2", at: 3, text: TABLE_TEXT }),
        message({ id: "m3", at: 2, dataResult: { botId: "bot-1", cardId: "c1", title: "Sales by product", kind: "table" } }),
        message({ id: "m4", at: 4, attachments: [{ kind: "file", path: "/files/report.pdf", mime: "application/pdf", name: "report.pdf" }] }),
        message({ id: "m5", at: 5, role: "user", text: TABLE_TEXT }),
      ]),
    ], []);
    expect(entries.map((entry) => [entry.kind, entry.title])).toEqual([
      ["file", "report.pdf"],
      ["table", "Here is the tidy table:"],
      ["data", "Sales by product"],
    ]);
  });

  it("prefers the data card when a message carries both a card and a table", () => {
    const entries = shelfEntries([
      bot([message({ id: "m1", at: 1, text: TABLE_TEXT, dataResult: { botId: "bot-1", cardId: "c1", title: "Sales", kind: "table" } })]),
    ], []);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.kind).toBe("data");
  });

  it("lists each file attachment separately, and reads rooms too", () => {
    const entries = shelfEntries([], [
      group([message({
        id: "m1", at: 1,
        attachments: [
          { kind: "file", path: "/files/a.pdf", mime: "application/pdf", name: "a.pdf" },
          { kind: "image", path: "/files/b.png", mime: "image/png", name: "b.png" },
        ],
      })]),
    ]);
    expect(entries.map((entry) => entry.title)).toEqual(["a.pdf", "b.png"]);
    expect(entries[0]?.detail).toBe("Room");
  });

  it("names the bot that produced a room result, not the room", () => {
    const entries = shelfEntries([], [
      group([message({ id: "m1", at: 1, dataResult: { botId: "bot-2", cardId: "c9", title: "Room sales", kind: "table" } })]),
    ]);
    expect(entries[0]?.botId).toBe("g-1");
    expect(entries[0]?.resultBotId).toBe("bot-2");
    const table = shelfEntries([], [
      group([message({ id: "m2", at: 2, text: TABLE_TEXT, from: { botId: "bot-2", name: "Bo", color: "blue" } })]),
    ]);
    expect(table[0]?.botId).toBe("g-1");
    expect(table[0]?.resultBotId).toBe("bot-2");
  });

  it("marks the first-win result with its template", () => {
    const entries = shelfEntries(
      [bot([message({ id: "m2", at: 3, text: TABLE_TEXT })])],
      [],
      { templateId: "clean-csv", resultMessageId: "m2" },
    );
    expect(entries[0]?.templateId).toBe("clean-csv");
  });
});

describe("mergeServerEntries", () => {
  const entry = (over: { id: string; at: number; title?: string; messageId?: string }): ShelfEntry => ({
    kind: "table", detail: "Ada", botId: "bot-1", threadId: "t1",
    title: over.title ?? over.id, messageId: over.messageId ?? over.id, ...over,
  } as unknown as ShelfEntry);

  it("keeps the server's entry over a client duplicate, appends client-only entries, newest first", () => {
    const merged = mergeServerEntries(
      [entry({ id: "table:m2", at: 2, title: "Server copy" }), entry({ id: "table:m3", at: 3 })],
      [entry({ id: "table:m1", at: 1 }), entry({ id: "table:m2", at: 2, title: "Client copy" })],
    );
    expect(merged.map((one) => one.id)).toEqual(["table:m3", "table:m2", "table:m1"]);
    expect(merged[1]?.title).toBe("Server copy");
  });

  it("marks the first-win result with its template, on either side of the merge", () => {
    const merged = mergeServerEntries(
      [entry({ id: "table:m2", at: 2, messageId: "m2" })],
      [entry({ id: "table:m1", at: 1, messageId: "m1" })],
      { templateId: "clean-csv", resultMessageId: "m2" },
    );
    expect(merged.find((one) => one.messageId === "m2")?.templateId).toBe("clean-csv");
    expect(merged.find((one) => one.messageId === "m1")?.templateId).toBeUndefined();
  });
});

describe("shelfDownload", () => {
  it("builds a CSV download for a table entry and an attachment URL for a file entry", () => {
    const table = shelfEntries([bot([message({ id: "m2", at: 3, text: TABLE_TEXT })])], [])[0]!;
    const download = shelfDownload(table);
    expect(download?.name).toBe("Here is the tidy table:.csv");
    expect(download?.url.startsWith("blob:")).toBe(true);
    const file = shelfEntries([], [group([message({
      id: "m1", at: 1, attachments: [{ kind: "file", path: "/files/a b.pdf", mime: "application/pdf", name: "a b.pdf" }],
    })])])[0]!;
    expect(shelfDownload(file)).toEqual({ url: "/api/attachments/a%20b.pdf", name: "a b.pdf" });
    const data = shelfEntries([bot([message({ id: "m1", at: 1, dataResult: { botId: "bot-1", cardId: "c1", title: "Sales", kind: "table" } })])], [])[0]!;
    expect(shelfDownload(data)).toBeNull();
  });
});
