import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { messageHasTable } from "@/lib/first-win";
import { isCsvFormula, tableDelimiter, type TextTable } from "@/lib/table-data";
import type { Bot, Group, Message } from "@/state/store";

export type ShelfKind = "table" | "data" | "file";

export interface ShelfEntry {
  id: string;
  kind: ShelfKind;
  title: string;
  detail: string;
  botId: string;
  /** The bot that produced the result, when it differs from the chat's id (a room's result). */
  resultBotId?: string;
  threadId: string;
  messageId: string;
  at: number;
  /** The template that produced this result, when the first-win record names it: enables Save as template. */
  templateId?: string;
  /** For data entries: the card to open and export. */
  cardId?: string;
  /** For file entries: the attachment name for the download URL. */
  fileName?: string;
  /** For table entries: the message text the CSV is built from. */
  tableText?: string;
}

/** How many results the shelf keeps: newest first. */
export const SHELF_LIMIT = 10;

function firstLine(text: string): string {
  const line = (text.split("\n").map((part) => part.trim()).find((part) => part.length > 0) ?? "").replace(/^\|/, "").trim();
  return line.length > 60 ? `${line.slice(0, 57)}…` : line;
}

function basename(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}

function entriesForMessage(
  message: Message,
  owner: { id: string; threadId: string; name: string },
  firstWin?: { templateId: string | null; resultMessageId: string | null },
): ShelfEntry[] {
  const resultBotId = message.dataResult?.botId ?? message.from?.botId;
  const base = {
    botId: owner.id,
    threadId: owner.threadId,
    messageId: message.id,
    at: message.at,
    detail: owner.name,
    ...(resultBotId ? { resultBotId } : {}),
    ...(message.id === firstWin?.resultMessageId && firstWin.templateId ? { templateId: firstWin.templateId } : {}),
  };
  if (message.dataResult) {
    return [{
      ...base,
      id: `data:${message.id}`,
      kind: "data",
      title: message.dataResult.title,
      cardId: message.dataResult.cardId,
    }];
  }
  const files = (message.attachments ?? []).filter((attachment) => attachment.kind === "file" || attachment.kind === "image");
  if (files.length > 0) {
    return files.map((attachment, index) => ({
      ...base,
      id: `file:${message.id}:${index}`,
      kind: "file" as const,
      title: attachment.name ?? basename(attachment.path),
      fileName: basename(attachment.path),
    }));
  }
  if (message.kind === "text" && messageHasTable(message.text ?? "")) {
    return [{
      ...base,
      id: `table:${message.id}`,
      kind: "table",
      title: firstLine(message.text ?? ""),
      tableText: message.text ?? "",
    }];
  }
  return [];
}

/** The server's entries first, then the loaded chats' entries it did not return, newest first: the
 * server scans every thread, the client fills in until that fetch lands, and anything it misses. */
export function mergeServerEntries(
  serverEntries: readonly ShelfEntry[],
  clientEntries: readonly ShelfEntry[],
  firstWin?: { templateId: string | null; resultMessageId: string | null },
): ShelfEntry[] {
  const templateId = firstWin?.templateId ?? null;
  const resultMessageId = firstWin?.resultMessageId ?? null;
  const withTemplate = (list: ShelfEntry[]) => templateId && resultMessageId
    ? list.map((entry) => entry.messageId === resultMessageId ? { ...entry, templateId } : entry)
    : list;
  const seen = new Set(serverEntries.map((entry) => entry.id));
  return withTemplate([...serverEntries, ...clientEntries.filter((entry) => !seen.has(entry.id))])
    .sort((a, b) => b.at - a.at);
}

/** The completed tables, reports, and draft files across chats, newest first: a bot reply counts only
 * when it carries a result — a data card, a file, or a table — never a plain reply. */
export function shelfEntries(
  bots: readonly Bot[],
  groups: readonly Group[],
  firstWin?: { templateId: string | null; resultMessageId: string | null },
  limit: number = SHELF_LIMIT,
): ShelfEntry[] {
  const entries: ShelfEntry[] = [];
  for (const owner of [...bots, ...groups]) {
    for (const message of owner.messages ?? []) {
      if (message.role !== "bot") continue;
      entries.push(...entriesForMessage(message, owner, firstWin));
    }
  }
  entries.sort((a, b) => b.at - a.at);
  return entries.slice(0, limit);
}

function csvCell(cell: string): string {
  const value = isCsvFormula(cell) ? `'${cell.trim()}` : cell.trim();
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

type MarkdownTable = Extract<ReturnType<typeof fromMarkdown>["children"][number], { type: "table" }>;
type MarkdownCell = MarkdownTable["children"][number]["children"][number];
type MarkdownInline = MarkdownCell["children"][number];

function inlineText(node: MarkdownInline): string {
  switch (node.type) {
    case "text":
    case "inlineCode":
    case "html":
      return node.value;
    case "image":
    case "imageReference":
      return node.alt ?? "";
    case "break":
      return "\n";
    default:
      return "children" in node ? node.children.map(inlineText).join("") : "";
  }
}

function cellText(cell: MarkdownCell): string {
  return cell.children.map(inlineText).join("");
}

/** The first markdown table as CSV: its header and body rows, cells quoted as needed. The delimiter row is
 * structure, not data, and escaped pipes stay inside their cell. */
export function tableToCsv(text: string): string {
  const tree = fromMarkdown(text, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  const table = tree.children.find((node) => node.type === "table");
  if (!table) return "";
  return table.children
    .map((row) => row.children.map((cell) => csvCell(cellText(cell))).join(","))
    .join("\n");
}

/** The first markdown table as a table: its header and body rows as plain cell text. */
export function markdownTableToTextTable(text: string): TextTable | null {
  const tree = fromMarkdown(text, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  const table = tree.children.find((node) => node.type === "table");
  if (!table) return null;
  const [header, ...body] = table.children;
  return {
    headers: header?.children.map((cell) => cellText(cell)) ?? [],
    rows: body.map((row) => row.children.map((cell) => cellText(cell))),
  };
}

export interface CsvSourceAttachment { path: string; name: string; delimiter: "," | "\t"; messageId: string }

/** The CSV the person sent for a cleaning: the first table file on a user message at or before the
 * result, so the bundled sample and their own file both count. */
export function csvSourceAttachment(
  messages: readonly Message[],
  resultMessageId: string,
): CsvSourceAttachment | null {
  const resultIndex = messages.findIndex((message) => message.id === resultMessageId);
  const scanned = resultIndex < 0 ? messages : messages.slice(0, resultIndex + 1);
  for (const message of scanned) {
    if (message.role !== "user") continue;
    for (const attachment of message.attachments ?? []) {
      if (attachment.kind !== "file") continue;
      const delimiter = tableDelimiter(attachment.name) ?? tableDelimiter(attachment.path);
      if (delimiter) return { path: attachment.path, name: attachment.name, delimiter, messageId: message.id };
    }
  }
  return null;
}

/** The browser download for a shelf entry: a table becomes a CSV file, a file entry its attachment URL. */
export function shelfDownload(entry: ShelfEntry): { url: string; name: string } | null {
  if (entry.kind === "table" && entry.tableText) {
    const blob = new Blob([tableToCsv(entry.tableText)], { type: "text/csv" });
    return { url: URL.createObjectURL(blob), name: `${entry.title || "table"}.csv` };
  }
  if (entry.kind === "file" && entry.fileName) {
    return { url: `/api/attachments/${encodeURIComponent(entry.fileName)}`, name: entry.fileName };
  }
  return null;
}
