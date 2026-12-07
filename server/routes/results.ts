// The Results shelf's server source: completed tables, reports, and draft files across every thread.
//   GET    /api/results                    the newest results the caller can see, newest first
//   GET    /api/results/library            the library's whole list: the shelf's ten are only its head
// The scan reads the message database, not the loaded chats.
import { listResultMessages, type ResultMessageRow } from "../message-db.ts";
import type { VisibleSet } from "../bot-visibility.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { Store } from "../store.ts";
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

/** How many results the shelf shows: newest first. */
export const RESULTS_LIMIT = 10;
/** Rows scanned per request: visibility filtering and table checks drop some, so the scan oversamples. */
const RESULTS_SCAN = 100;
/** How many results the library lists: newest first. */
export const LIBRARY_LIMIT = 200;
/** Rows scanned per library request: same oversampling as the shelf, scaled to the library's cap. */
const LIBRARY_SCAN = 2000;

export interface ResultsShelfEntry {
  id: string;
  kind: "table" | "data" | "file";
  title: string;
  detail: string;
  botId: string;
  /** The bot that produced the result, when it differs from the chat's id (a room's result). */
  resultBotId?: string;
  threadId: string;
  messageId: string;
  at: number;
  cardId?: string;
  fileName?: string;
  tableText?: string;
}

export interface ResultsRouteDeps {
  store: Pick<Store, "botByThread" | "groupByThread">;
  visible(auth: RequestAuth): Pick<VisibleSet, "thread">;
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.split("|").length > 2;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.includes("-") && /^[\s|:|-]+$/.test(trimmed);
}

function hasTable(text: string): boolean {
  const lines = text.split("\n");
  return lines.some((line, index) => isTableRow(line) && isTableSeparator(lines[index + 1] ?? ""));
}

function firstLine(text: string): string {
  const line = (text.split("\n").map((part) => part.trim()).find((part) => part.length > 0) ?? "").replace(/^\|/, "").trim();
  return line.length > 60 ? `${line.slice(0, 57)}…` : line;
}

function basename(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}

function entriesForRow(row: ResultMessageRow, owner: { id: string; name: string }): ResultsShelfEntry[] {
  const base = {
    botId: owner.id,
    threadId: row.threadId,
    messageId: row.messageId,
    at: row.at,
    detail: owner.name,
    ...(row.dataResult?.botId ?? row.fromBotId ? { resultBotId: row.dataResult?.botId ?? row.fromBotId! } : {}),
  };
  if (row.dataResult) {
    return [{ ...base, id: `data:${row.messageId}`, kind: "data", title: row.dataResult.title, cardId: row.dataResult.cardId }];
  }
  const files = row.attachments.filter((attachment) => attachment.kind === "file" || attachment.kind === "image");
  if (files.length > 0) {
    return files.map((attachment, index) => ({
      ...base,
      id: `file:${row.messageId}:${index}`,
      kind: "file" as const,
      title: attachment.name ?? basename(attachment.path),
      fileName: basename(attachment.path),
    }));
  }
  if (row.kind === "text" && row.text && hasTable(row.text)) {
    return [{ ...base, id: `table:${row.messageId}`, kind: "table", title: firstLine(row.text), tableText: row.text }];
  }
  return [];
}

export function createResultsRoutes(deps: ResultsRouteDeps): RouteHandler {
  return async (ctx: RouteContext) => {
    const { res, path, method, auth, json } = ctx;
    if (method !== "GET") return PASS;
    const collect = (limit: number, scan: number): ResultsShelfEntry[] => {
      const visible = deps.visible(auth);
      const entries: ResultsShelfEntry[] = [];
      for (const row of listResultMessages(scan)) {
        if (entries.length >= limit) break;
        if (!visible.thread(row.threadId)) continue;
        const owner = deps.store.botByThread(row.threadId) ?? deps.store.groupByThread(row.threadId);
        if (!owner) continue;
        entries.push(...entriesForRow(row, owner));
      }
      return entries.slice(0, limit);
    };
    if (path === "/api/results") return json(res, 200, { entries: collect(RESULTS_LIMIT, RESULTS_SCAN) });
    if (path === "/api/results/library") return json(res, 200, { entries: collect(LIBRARY_LIMIT, LIBRARY_SCAN) });
    return PASS;
  };
}
