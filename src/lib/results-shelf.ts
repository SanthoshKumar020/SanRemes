import { messageHasTable } from "@/lib/first-win";
import { isCsvFormula } from "@/lib/table-data";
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

function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell.trim()));
}

/** A markdown table as CSV: the header and body rows, the separator row dropped, cells quoted as needed. */
export function tableToCsv(text: string): string {
  const rows: string[][] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
    if (isSeparatorRow(cells)) continue;
    rows.push(cells);
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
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
