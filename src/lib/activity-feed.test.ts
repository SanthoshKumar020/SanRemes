import { describe, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";
import {
  briefCompletedToday, buildFeedItems, filterFeedItems, groupFeedByDay,
  type FeedNeedInput,
} from "./activity-feed";
import type { ActivityEntry } from "./activity";
import type { Bot, Group, Message } from "@/state/store";
import type { Routine, RoutineRun } from "./routines";

setLocale("en");

const NOW = new Date("2026-11-30T10:00:00").getTime();

const makeMessage = (over: Record<string, unknown> = {}): Message => ({
  id: "m1", role: "user", kind: "text", text: "Hello", at: NOW, ...over,
}) as unknown as Message;

const makeBot = (over: Record<string, unknown> = {}): Bot => ({
  id: "bot-1", threadId: "thread-1", name: "Ada", title: "", description: "",
  hidden: false, messages: [], tasks: [], activity: undefined, yourAccess: "edit",
  modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
  ...over,
}) as unknown as Bot;

const makeRoutine = (over: Record<string, unknown> = {}): Routine => ({
  id: "routine-1", name: "Morning brief", enabled: true, ...over,
}) as unknown as Routine;

const makeRun = (over: Record<string, unknown> = {}): RoutineRun => ({
  id: "run-1", routineId: "routine-1", routineName: "Morning brief", botId: "bot-1",
  createdAt: NOW - 1000, scheduledFor: NOW - 1000, status: "completed", manual: false,
  runOn: "server", target: { type: "bot" }, threadId: "thread-1", ...over,
}) as unknown as RoutineRun;

const need = (over: Record<string, unknown> = {}): FeedNeedInput => ({
  id: "need-1", at: NOW - 500, title: "Ada is asking", text: "Which file?", threadId: "thread-1", botId: "bot-1",
  ...over,
});

const approval = (over: Record<string, unknown> = {}): ActivityEntry => ({
  type: "approval", at: new Date(NOW - 2000).toISOString(), who: "Someone", what: "user-approved",
  source: "user", bot: "Ada", tool: "search", threadId: "thread-1", ...over,
}) as ActivityEntry;

const change = (over: Record<string, unknown> = {}): ActivityEntry => ({
  type: "admin", at: new Date(NOW - 3000).toISOString(), who: "Someone", what: "config",
  action: "config.update", ...over,
}) as ActivityEntry;

const base = (over: Record<string, unknown> = {}) => ({
  bots: [] as Bot[],
  groups: [] as Group[],
  routines: [] as Routine[],
  routineRuns: [] as RoutineRun[],
  needs: [] as FeedNeedInput[],
  adminEntries: [] as ActivityEntry[],
  now: NOW,
  ...over,
});

describe("buildFeedItems", () => {
  it("merges needs, results, finished work, decisions and changes newest first", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "done-1", role: "bot", text: "Draft is ready", at: NOW - 4000, turnCompletedAt: NOW - 4000 }),
      ],
    });
    const items = buildFeedItems(base({
      bots: [bot],
      needs: [need()],
      adminEntries: [approval(), change()],
    }));
    expect(items.map((item) => item.kind)).toEqual(["needs", "decision", "change", "done"]);
    expect(items[0]?.target).toEqual({ type: "chat", botId: "bot-1", threadId: "thread-1", messageId: undefined, markRead: undefined });
  });

  it("shows a finished turn once, as its result, when it produced one", () => {
    const bot = makeBot({
      messages: [
        makeMessage({
          id: "done-1", role: "bot", text: "| A | B |\n|---|---|\n| 1 | 2 |", at: NOW - 1000, turnCompletedAt: NOW - 1000,
        }),
      ],
    });
    const items = buildFeedItems(base({ bots: [bot] }));
    expect(items.map((item) => item.kind)).toEqual(["result"]);
  });

  it("lists a failed tool step and a failed routine run as failed", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "step-1", role: "bot", kind: "activity", at: NOW - 1000, tool: { name: "search", ok: false } }),
      ],
    });
    const items = buildFeedItems(base({
      bots: [bot],
      routines: [makeRoutine()],
      routineRuns: [makeRun({ id: "run-2", status: "failed" })],
    }));
    expect(items.filter((item) => item.kind === "failed")).toHaveLength(2);
    expect(items.find((item) => item.id.startsWith("failed:bot-1:step-1"))?.title).toBe("search");
  });

  it("counts a completed routine run as finished work and skips counted skips", () => {
    const items = buildFeedItems(base({
      bots: [makeBot()],
      routines: [makeRoutine()],
      routineRuns: [
        makeRun(),
        makeRun({ id: "run-3", skipped: { count: 2, firstAt: NOW - 5000, lastAt: NOW - 4000 } }),
      ],
    }));
    expect(items.map((item) => item.kind)).toEqual(["done"]);
    expect(items[0]?.title).toBe("Morning brief");
  });

  it("caps the timeline at fifty lines", () => {
    const entries = Array.from({ length: 60 }, (_, index) => change({ at: new Date(NOW - index * 1000).toISOString(), action: `config.update${index}` }));
    expect(buildFeedItems(base({ adminEntries: entries }))).toHaveLength(50);
  });
});

describe("filterFeedItems", () => {
  it("groups finished work with failures and decisions with changes", () => {
    const items = buildFeedItems(base({
      bots: [makeBot({
        messages: [
          makeMessage({ id: "done-1", role: "bot", text: "Done", at: NOW - 1000, turnCompletedAt: NOW - 1000 }),
          makeMessage({ id: "step-1", role: "bot", kind: "activity", at: NOW - 900, tool: { name: "search", ok: false } }),
        ],
      })],
      needs: [need()],
      adminEntries: [approval(), change()],
    }));
    expect(filterFeedItems(items, "done").map((item) => item.kind).sort()).toEqual(["done", "failed"]);
    expect(filterFeedItems(items, "decisions").map((item) => item.kind).sort()).toEqual(["change", "decision"]);
    expect(filterFeedItems(items, "needs")).toHaveLength(1);
    expect(filterFeedItems(items, "results")).toHaveLength(0);
    expect(filterFeedItems(items, "all")).toHaveLength(items.length);
  });
});

describe("groupFeedByDay", () => {
  it("labels today and yesterday in words", () => {
    const items = buildFeedItems(base({
      needs: [
        need({ id: "n1", at: NOW - 1000 }),
        need({ id: "n2", at: NOW - 25 * 60 * 60_000 }),
        need({ id: "n3", at: NOW - 49 * 60 * 60_000 }),
      ],
    }));
    const days = groupFeedByDay(items, new Date(NOW));
    expect(days.map((day) => day.label)).toEqual(["Today", "Yesterday", expect.stringContaining("Nov")]);
    expect(days.map((day) => day.items.length)).toEqual([1, 1, 1]);
  });
});

describe("briefCompletedToday", () => {
  it("takes each bot's latest finished turn today and skips hidden bots", () => {
    const rows = briefCompletedToday([
      makeBot({
        messages: [
          makeMessage({ id: "old", role: "bot", text: "Old", at: NOW - 90000, turnCompletedAt: NOW - 90000 }),
          makeMessage({ id: "new", role: "bot", text: "Done today", at: NOW - 1000, turnCompletedAt: NOW - 1000 }),
        ],
      }),
      makeBot({ id: "bot-2", threadId: "thread-2", name: "Bo", hidden: true, messages: [makeMessage({ role: "bot", text: "Hidden", at: NOW, turnCompletedAt: NOW })] }),
    ], NOW);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ messageId: "new", detail: "Done today" });
  });
});
