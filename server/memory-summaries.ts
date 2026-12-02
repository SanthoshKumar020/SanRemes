// Versioned, cursor-bounded thread summaries: long threads get summarised into one file-based Markdown record
// per thread, so the turn can carry the summary instead of re-reading everything. The summary covers a prefix
// of the thread (covered_from..covered_to are message ids); each version advances covered_to and the content
// digests the newest chunk. The engine's own session compaction is untouched: this is the durable record of
// what rotated out of the replay transcript.
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, sep } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { redactSecretsInText } from "./redact.ts";
import type { Message } from "./store.ts";
import { ensureWorkspace, workspaceDir } from "./workspace.ts";

/** A thread needs this many messages before it is summarised at all. */
export const SUMMARY_MIN_MESSAGES = 40;
/** The newest messages stay uncovered, word for word, past the summary. */
export const SUMMARY_KEEP_TAIL = 10;
/** New messages beyond the previous cursor before a new version is written. */
export const SUMMARY_MIN_NEW = 8;
/** History items one summary's content draws from, newest first within the covered range. */
export const SUMMARY_MAX_ITEMS = 24;
/** Chars kept per history item. */
export const SUMMARY_LINE_CHARS = 240;
/** Chars kept in a summary's content. */
export const SUMMARY_MAX_CHARS = 3_000;

export const SUMMARY_DIR = "summaries";

export interface ThreadSummary {
  version: number;
  coveredFrom: string;
  coveredTo: string;
  itemCount: number;
  updatedAt: string;
  content: string;
}

const THREAD_ID = /^[\w-]{1,128}$/;
const BOT_ID = /^[\w-]{1,128}$/;

export function summaryPath(threadId: string): string {
  return `memory/${SUMMARY_DIR}/${threadId}.md`;
}

function assertIds(botId: string, threadId: string): void {
  if (!BOT_ID.test(botId) || !THREAD_ID.test(threadId)) throw new Error("invalid bot or thread id");
}

/** A bot can turn memory/ into a symlink to anywhere, so the real path must stay inside the workspace. */
export function resolveSummaryPath(botId: string, threadId: string): string {
  assertIds(botId, threadId);
  const root = workspaceDir(botId);
  const absolute = join(root, "memory", SUMMARY_DIR, `${threadId}.md`);
  let realRoot: string;
  try {
    realRoot = realpathSync(root);
  } catch {
    return absolute;
  }
  let ancestor = dirname(absolute);
  while (!existsSync(ancestor) && ancestor !== root) ancestor = dirname(ancestor);
  const realAncestor = realpathSync(ancestor);
  if (realAncestor !== realRoot && !realAncestor.startsWith(realRoot + sep)) {
    throw new Error(`summary path escapes the workspace: ${threadId}`);
  }
  try {
    if (lstatSync(absolute).isSymbolicLink()) throw new Error(`summary file is a link, not a file: ${threadId}`);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("summary file is a link")) throw error;
  }
  return absolute;
}

const HEADER = /^([a-z_]+): (.*)$/;

export function parseSummary(text: string): ThreadSummary | null {
  const [head, ...rest] = text.split("\n\n");
  if (head === undefined || !head.startsWith("# Thread summary\n")) return null;
  const fields = new Map<string, string>();
  for (const line of head.split("\n").slice(1)) {
    const match = HEADER.exec(line);
    if (match) fields.set(match[1]!, match[2]!.trim());
  }
  const version = Number(fields.get("version"));
  const itemCount = Number(fields.get("item_count"));
  const coveredFrom = fields.get("covered_from");
  const coveredTo = fields.get("covered_to");
  const updatedAt = fields.get("updated_at");
  const content = rest.join("\n\n").trim().slice(0, SUMMARY_MAX_CHARS);
  if (!Number.isSafeInteger(version) || version < 1 || !coveredFrom || !coveredTo || !updatedAt
    || !Number.isSafeInteger(itemCount) || itemCount < 1 || !content) return null;
  return { version, coveredFrom, coveredTo, itemCount, updatedAt, content };
}

export function renderSummary(summary: ThreadSummary): string {
  return [
    "# Thread summary",
    `version: ${summary.version}`,
    `covered_from: ${summary.coveredFrom}`,
    `covered_to: ${summary.coveredTo}`,
    `item_count: ${summary.itemCount}`,
    `updated_at: ${summary.updatedAt}`,
    "",
    summary.content,
    "",
  ].join("\n");
}

export function readSummary(botId: string, threadId: string): ThreadSummary | null {
  try {
    return parseSummary(readFileSync(resolveSummaryPath(botId, threadId), "utf8"));
  } catch {
    return null;
  }
}

export function writeSummary(botId: string, threadId: string, summary: ThreadSummary): ThreadSummary {
  assertIds(botId, threadId);
  ensureWorkspace(botId);
  mkdirSync(join(workspaceDir(botId), "memory", SUMMARY_DIR), { recursive: true, mode: 0o700 });
  const stored: ThreadSummary = { ...summary, content: redactSecretsInText(summary.content).slice(0, SUMMARY_MAX_CHARS) };
  writeFileAtomic(resolveSummaryPath(botId, threadId), renderSummary(stored), { mode: 0o600 });
  return stored;
}

type SummaryLine = Pick<Message, "role" | "kind" | "text">;

function lineText(line: SummaryLine): string | null {
  if (line.kind !== "text" && line.kind !== undefined) return null;
  const text = (line.text ?? "").replace(/\s+/g, " ").trim();
  return text ? text : null;
}

/** The content of one version: the newest items of the covered range, one line each, in thread order. */
export function buildSummaryContent(messages: readonly SummaryLine[]): string {
  const lines: string[] = [];
  for (const message of [...messages].reverse()) {
    const text = lineText(message);
    if (!text) continue;
    const speaker = message.role === "user" ? "User" : "Assistant";
    const clipped = text.length > SUMMARY_LINE_CHARS ? `${text.slice(0, SUMMARY_LINE_CHARS)}…` : text;
    lines.unshift(`${speaker}: ${clipped}`);
    if (lines.length >= SUMMARY_MAX_ITEMS) break;
  }
  const joined = lines.join("\n");
  return joined.length > SUMMARY_MAX_CHARS ? `${joined.slice(0, SUMMARY_MAX_CHARS - 1)}…` : joined;
}

/** Message ids up to and including the summary's cursor, in thread order: the ones the summary stands in for. */
export function coveredMessageIds(messages: readonly Pick<Message, "id">[], summary: ThreadSummary | null): string[] {
  if (!summary) return [];
  const out: string[] = [];
  for (const message of messages) {
    out.push(message.id);
    if (message.id === summary.coveredTo) break;
  }
  return out.length && out[out.length - 1] === summary.coveredTo ? out : [];
}

/** The block a turn carries in front of its message when the thread has a summary. */
export function summaryBlock(summary: ThreadSummary): string {
  return `[Earlier in this conversation (summary v${summary.version}, covering ${summary.itemCount} messages up to ${summary.coveredTo}):\n${summary.content}]`;
}

/** Summarise the thread's older messages when enough new ones have arrived since the last version, and return the
 * latest summary. Never throws: a summary is an optimisation, and a turn must not fail over it. */
export function ensureThreadSummary(
  botId: string,
  threadId: string,
  messages: readonly Message[],
  now: number = Date.now(),
): ThreadSummary | null {
  try {
    const prev = readSummary(botId, threadId);
    if (messages.length < SUMMARY_MIN_MESSAGES) return prev;
    // A fresh start cut the thread before the previous cursor: the summary stays as the record of that
    // earlier conversation, and nothing new is covered until the thread grows past it again.
    const prevIndex = prev ? messages.findIndex((message) => message.id === prev.coveredTo) : -1;
    if (prev && prevIndex === -1) return prev;
    const start = prev ? prevIndex + 1 : 0;
    const end = messages.length - SUMMARY_KEEP_TAIL;
    if (end - start < SUMMARY_MIN_NEW) return prev;
    const fresh = messages.slice(Math.max(0, start), end);
    if (!fresh.length) return prev;
    const coveredTo = fresh[fresh.length - 1]!.id;
    const fromIndex = prev ? messages.findIndex((message) => message.id === prev.coveredFrom) : 0;
    const itemCount = messages.findIndex((message) => message.id === coveredTo) - Math.max(0, fromIndex) + 1;
    return writeSummary(botId, threadId, {
      version: (prev?.version ?? 0) + 1,
      coveredFrom: prev?.coveredFrom ?? fresh[0]!.id,
      coveredTo,
      itemCount,
      updatedAt: new Date(now).toISOString(),
      content: buildSummaryContent(fresh),
    });
  } catch {
    return null;
  }
}
