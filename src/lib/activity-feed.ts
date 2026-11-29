import { namesLocale } from "./clock-time";
import { describeEntry, whoLabel, type ActivityEntry } from "./activity";
import { isToolStep } from "./activity-runs";
import { t } from "./i18n";
import { relativeTime } from "./memory";
import { isCountedSkip, type Routine, type RoutineRun } from "./routines";
import { routineRunLabel, routineRunTime } from "./routine-display";
import { shelfEntries, type ShelfEntry } from "./results-shelf";
import type { InboxRow } from "../../shared/inbox";
import type { NeedsYouItem } from "../../shared/today";
import type { Bot, Group } from "@/state/store";

/** One line of the unified feed: what a bot finished or failed, a result it
 * saved, something that needs the person, or a decision or change from the
 * admin log. Every line opens the thing it came from. */
export type FeedTarget =
  | { type: "chat"; botId: string; threadId: string; messageId?: string; markRead?: boolean }
  | { type: "result"; entry: ShelfEntry }
  | { type: "inbox"; rowId: string }
  | { type: "activity" };

export type FeedKind = "needs" | "result" | "done" | "failed" | "decision" | "change";

export interface FeedItem {
  id: string;
  kind: FeedKind;
  at: number;
  title: string;
  detail: string;
  botName?: string;
  /** "approved" / "declined" for a decision line, so the review can count it. */
  decision?: "approved" | "declined" | "other";
  target: FeedTarget;
}

export type FeedFilter = "all" | "needs" | "results" | "done" | "decisions";

/** How many lines the feed keeps: newest first. */
export const FEED_LIMIT = 50;

export interface BriefDoneItem {
  botId: string;
  threadId: string;
  messageId: string;
  botName: string;
  detail: string;
  at: number;
}

/** What bots finished today: each bot's latest finished turn, from its messages' completed-turn stamps. */
export function briefCompletedToday(bots: readonly Bot[], now = Date.now()): BriefDoneItem[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const dayStart = start.getTime();
  const rows: BriefDoneItem[] = [];
  for (const bot of bots) {
    if (bot.hidden) continue;
    const done = bot.messages.filter(
      (message) => message.role === "bot" && message.kind === "text" && (message.turnCompletedAt ?? 0) >= dayStart && (message.text ?? "").trim(),
    );
    const last = done[done.length - 1];
    if (last) {
      rows.push({
        botId: bot.id,
        threadId: bot.threadId,
        messageId: last.id,
        botName: bot.name,
        detail: (last.text ?? "").split("\n")[0] ?? "",
        at: last.turnCompletedAt ?? last.at,
      });
    }
  }
  return rows.sort((a, b) => b.at - a.at).slice(0, 3);
}

/** A Needs You item already titled by its caller, with what opening it needs. */
export interface FeedNeedInput {
  id: string;
  at: number;
  title: string;
  text?: string;
  threadId?: string | null;
  botId?: string;
  messageId?: string;
  markRead?: boolean;
  inboxRowId?: string;
}

export function needsYouToFeedInput(item: NeedsYouItem, title: string, text?: string): FeedNeedInput {
  return {
    id: item.id,
    at: item.at,
    title,
    text: text ?? ("text" in item ? item.text : undefined),
    threadId: item.threadId,
    botId: "botId" in item ? item.botId : item.botIds[0],
    messageId: "messageId" in item ? item.messageId : undefined,
    markRead: item.kind === "message",
  };
}

export function inboxRowToFeedInput(row: InboxRow): FeedNeedInput {
  return { id: `inbox:${row.id}`, at: row.at, title: row.text, inboxRowId: row.id };
}

function firstLine(text: string): string {
  const line = text.split("\n").map((part) => part.trim()).find((part) => part.length > 0) ?? "";
  return line.length > 60 ? `${line.slice(0, 57)}…` : line;
}

function botForThread(bots: readonly Bot[], threadId: string): Bot | undefined {
  return bots.find((bot) => bot.threadId === threadId || bot.tasks?.some((task) => task.threadId === threadId));
}

const APPROVED = new Set(["user-approved", "auto-approved"]);
const DECLINED = new Set(["user-denied", "auto-denied"]);

function adminItem(entry: ActivityEntry, bots: readonly Bot[]): FeedItem {
  if (entry.type === "approval") {
    const bot = entry.threadId ? botForThread(bots, entry.threadId) : undefined;
    return {
      id: `decision:${entry.at}:${entry.threadId}:${entry.what}`,
      kind: "decision",
      at: Date.parse(entry.at),
      title: describeEntry(entry),
      detail: entry.summary ? firstLine(entry.summary) : whoLabel(entry.who),
      botName: entry.bot,
      decision: APPROVED.has(entry.what) ? "approved" : DECLINED.has(entry.what) ? "declined" : "other",
      target: bot ? { type: "chat", botId: bot.id, threadId: entry.threadId } : { type: "activity" },
    };
  }
  return {
    id: `change:${entry.at}:${entry.action}:${entry.target?.id ?? entry.target?.name ?? ""}`,
    kind: "change",
    at: Date.parse(entry.at),
    title: describeEntry(entry),
    detail: whoLabel(entry.who),
    target: { type: "activity" },
  };
}

export interface FeedInput {
  bots: readonly Bot[];
  groups: readonly Group[];
  routines: readonly Routine[];
  routineRuns: readonly RoutineRun[];
  needs: readonly FeedNeedInput[];
  adminEntries: readonly ActivityEntry[];
  firstWin?: { templateId: string | null; resultMessageId: string | null };
  now?: number;
}

/** The timeline from what already exists: finished turns, failed steps and
 * routine runs from the store, results from the shelf, open needs, and the
 * admin log's decisions and changes. A finished turn that produced a result
 * appears once, as the result. */
export function buildFeedItems(input: FeedInput): FeedItem[] {
  const now = input.now ?? Date.now();
  const items: FeedItem[] = [];
  const resultEntries = shelfEntries(input.bots, input.groups, input.firstWin);
  const resultMessageIds = new Set(resultEntries.map((entry) => entry.messageId));
  for (const entry of resultEntries) {
    const bot = input.bots.find((candidate) => candidate.id === entry.botId)
      ?? input.groups.find((candidate) => candidate.id === entry.botId);
    items.push({
      id: `result:${entry.id}`,
      kind: "result",
      at: entry.at,
      title: entry.title,
      detail: bot?.name ?? entry.detail,
      botName: bot?.name,
      target: { type: "result", entry },
    });
  }
  for (const row of briefCompletedToday(input.bots, now)) {
    if (resultMessageIds.has(row.messageId)) continue;
    items.push({
      id: `done:${row.botId}:${row.messageId}`,
      kind: "done",
      at: row.at,
      title: firstLine(row.detail),
      detail: row.botName,
      botName: row.botName,
      target: { type: "chat", botId: row.botId, threadId: row.threadId, messageId: row.messageId },
    });
  }
  for (const bot of input.bots) {
    if (bot.hidden) continue;
    for (const message of bot.messages) {
      if (!isToolStep(message) || message.tool.ok !== false) continue;
      const label = message.tool.label ?? message.tool.name;
      items.push({
        id: `failed:${bot.id}:${message.id}`,
        kind: "failed",
        at: message.at,
        title: label,
        detail: bot.name,
        botName: bot.name,
        target: { type: "chat", botId: bot.id, threadId: bot.threadId, messageId: message.id },
      });
    }
  }
  const routineName = new Map(input.routines.map((routine) => [routine.id, routine.name]));
  for (const run of input.routineRuns) {
    if (isCountedSkip(run)) continue;
    const failed = run.status === "failed" || run.status === "missed" || (run.status === "completed" && !!run.error);
    if (run.status !== "completed" && !failed) continue;
    const bot = input.bots.find((candidate) => candidate.id === run.botId);
    const threadId = run.resultsThreadId ?? run.threadId ?? run.sourceThreadId;
    if (!threadId) continue;
    items.push({
      id: `routine:${run.id ?? run.routineId}:${routineRunTime(run)}`,
      kind: failed ? "failed" : "done",
      at: routineRunTime(run),
      title: routineName.get(run.routineId) ?? routineRunLabel(run),
      detail: bot ? `${bot.name} · ${routineRunLabel(run)}` : routineRunLabel(run),
      botName: bot?.name,
      target: { type: "chat", botId: run.botId, threadId },
    });
  }
  for (const need of input.needs) {
    items.push({
      id: `needs:${need.id}`,
      kind: "needs",
      at: need.at,
      title: need.title,
      detail: need.text ? firstLine(need.text) : "",
      target: need.inboxRowId
        ? { type: "inbox", rowId: need.inboxRowId }
        : need.threadId && need.botId
          ? { type: "chat", botId: need.botId, threadId: need.threadId, messageId: need.messageId, markRead: need.markRead }
          : { type: "activity" },
    });
  }
  for (const entry of input.adminEntries) items.push(adminItem(entry, input.bots));
  items.sort((a, b) => b.at - a.at);
  return items.slice(0, FEED_LIMIT);
}

export function filterFeedItems(items: readonly FeedItem[], filter: FeedFilter): FeedItem[] {
  switch (filter) {
    case "needs":
      return items.filter((item) => item.kind === "needs");
    case "results":
      return items.filter((item) => item.kind === "result");
    case "done":
      return items.filter((item) => item.kind === "done" || item.kind === "failed");
    case "decisions":
      return items.filter((item) => item.kind === "decision" || item.kind === "change");
    default:
      return [...items];
  }
}

const localDayKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function dayLabel(date: Date, now: Date): string {
  const key = localDayKey(date);
  if (key === localDayKey(now)) return t("chat.day.today");
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (key === localDayKey(yesterday)) return t("chat.day.yesterday");
  const part = (options: Intl.DateTimeFormatOptions) => date.toLocaleDateString(namesLocale(), options);
  const base = t("activity.day.date", { weekday: part({ weekday: "short" }), day: date.getDate(), month: part({ month: "short" }) });
  return date.getFullYear() === now.getFullYear() ? base : t("activity.day.dateYear", { date: base, year: date.getFullYear() });
}

export interface FeedDay {
  label: string;
  key: string;
  items: FeedItem[];
}

export function groupFeedByDay(items: readonly FeedItem[], now = new Date()): FeedDay[] {
  const days: FeedDay[] = [];
  for (const item of items) {
    const date = new Date(item.at);
    const key = localDayKey(date);
    const last = days[days.length - 1];
    if (last && last.key === key) last.items.push(item);
    else days.push({ key, label: dayLabel(date, now), items: [item] });
  }
  return days;
}

/** "3h ago", or the clock time for older lines. */
export function feedTime(at: number, now = Date.now()): string {
  if (now - at < 24 * 60 * 60_000 && now >= at) return relativeTime(at, now);
  const date = new Date(at);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
