import { describe, expect, it } from "vitest";
import { capRankedTools, rankTools } from "./tool-search.ts";
import type { CatalogTool } from "./mcp-directory.ts";

function tool(name: string, description: string): CatalogTool {
  return { name, description, inputSchema: { type: "object" } };
}

const MAIL = [
  tool("mail_list", "List mail messages in a folder, newest first."),
  tool("mail_send", "Send a mail message to one address."),
  tool("mail_read", "Read one mail message by its id."),
];
const DATA = [
  tool("table_list", "List tables in a database."),
  tool("table_query", "Run a query against a table."),
];
const ALL = [...MAIL, ...DATA];

describe("rankTools", () => {
  it("ranks the tools the query is about first", async () => {
    expect((await rankTools("send mail", ALL)).map((entry) => entry.name)).toEqual([
      "mail_send",
      "mail_read",
      "mail_list",
    ]);
  });

  it("puts an exact name match first", async () => {
    expect((await rankTools("mail_list", ALL))[0]?.name).toBe("mail_list");
  });

  it("returns nothing when no tool matches", async () => {
    expect(await rankTools("launch a rocket", ALL)).toEqual([]);
  });

  it("returns nothing for an empty query", async () => {
    expect(await rankTools("   ", ALL)).toEqual([]);
  });
});

describe("capRankedTools", () => {
  const entries = ALL.map((entry) => ({ tool: entry }));
  const ranked = [MAIL[1]!, MAIL[0]!, MAIL[2]!];

  it("keeps the ranked tools first, then the catalog order", () => {
    expect(capRankedTools(entries, ranked, 4).map((entry) => entry.tool.name)).toEqual([
      "mail_send",
      "mail_list",
      "mail_read",
      "table_list",
    ]);
  });

  it("keeps everything in catalog order without a limit", () => {
    expect(capRankedTools(entries, ranked, undefined).map((entry) => entry.tool.name)).toEqual([
      "mail_list",
      "mail_send",
      "mail_read",
      "table_list",
      "table_query",
    ]);
  });

  it("keeps everything when the limit covers the list", () => {
    expect(capRankedTools(entries, ranked, 5)).toHaveLength(5);
  });

  it("falls back to catalog order when nothing ranks", () => {
    expect(capRankedTools(entries, [], 2).map((entry) => entry.tool.name)).toEqual([
      "mail_list",
      "mail_send",
    ]);
  });
});
