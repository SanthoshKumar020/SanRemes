import { describe, expect, it } from "vitest";

import { firstWinState, firstWinTemplate } from "./first-win";
import { EMPTY_ONBOARDING, type OnboardingStatus } from "./onboarding";
import type { Bot as StoreBot, Message } from "@/state/store";

const makeMessage = (over: Record<string, unknown> = {}): Message => ({
  id: "m1", role: "user", kind: "text", text: "Hello", at: 1000, ...over,
}) as unknown as Message;

const makeBot = (over: Record<string, unknown> = {}): StoreBot => ({
  id: "bot-1", threadId: "thread-1", name: "Ada", title: "", description: "",
  hidden: false, messages: [], tasks: [], activity: undefined, yourAccess: "edit",
  modelSelection: { instanceId: "i1", model: "model" }, unread: false, notifications: true,
  ...over,
}) as unknown as StoreBot;

const record = (over: Record<string, unknown> = {}): OnboardingStatus => ({
  ...EMPTY_ONBOARDING,
  firstWin: { threadId: "thread-1", templateId: "clean-csv", startedAt: 1000 },
  ...over,
});

const TABLE_REPLY = "Here's your tidy table.\n\n| order_id | date | product |\n| --- | --- | --- |\n| 1001 | 2026-11-02 | Wireless Mouse |";

describe("firstWinState", () => {
  it("has not started without a record or a first win", () => {
    expect(firstWinState([], undefined)).toEqual({
      started: false, done: false, status: "running", detail: "", botId: null, templateId: null, resultMessageId: null,
    });
    expect(firstWinState([], EMPTY_ONBOARDING)).toEqual({
      started: false, done: false, status: "running", detail: "", botId: null, templateId: null, resultMessageId: null,
    });
  });

  it("started without the bot's chat, or without a reply in it", () => {
    expect(firstWinState([], record())).toEqual({
      started: true, done: false, status: "running", detail: "", botId: null, templateId: "clean-csv", resultMessageId: null,
    });
    expect(firstWinState([makeBot()], record())).toEqual({
      started: true, done: false, status: "running", detail: "", botId: "bot-1", templateId: "clean-csv", resultMessageId: null,
    });
  });

  it("ignores replies that finished before the job started, or never finished", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "m-old", role: "bot", text: "An old reply.", at: 900, turnCompletedAt: 900 }),
        makeMessage({ id: "m-open", role: "bot", text: "Still going.", at: 2000 }),
      ],
    });
    expect(firstWinState([bot], record())).toEqual({
      started: true, done: false, status: "running", detail: "", botId: "bot-1", templateId: "clean-csv", resultMessageId: null,
    });
  });

  it("ignores the person's own messages", () => {
    const bot = makeBot({ messages: [makeMessage({ id: "m-user", role: "user", text: "Clean it up.", at: 2000, turnCompletedAt: 2000 })] });
    expect(firstWinState([bot], record()).done).toBe(false);
  });

  it("is ready once the CSV job's reply carries the tidy table, with that reply's first line", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "m-user", role: "user", text: "Clean it up.", at: 1500 }),
        makeMessage({ id: "m-done", role: "bot", text: TABLE_REPLY, at: 2000, turnCompletedAt: 2000 }),
      ],
    });
    expect(firstWinState([bot], record())).toEqual({
      started: true, done: true, status: "ready", detail: "Here's your tidy table.",
      botId: "bot-1", templateId: "clean-csv", resultMessageId: "m-done",
    });
  });

  it("is ready when the reply carries a data result instead of a table", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "m-done", role: "bot", text: "Cleaned it.", at: 2000, turnCompletedAt: 2000, dataResult: { cardId: "c1", botId: "bot-1", title: "Tidy orders" } }),
      ],
    });
    expect(firstWinState([bot], record()).status).toBe("ready");
  });

  it("does not call a plain reply a win: asking for the file is needs-input", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "m-done", role: "bot", text: "Please attach the CSV and I'll clean it up.", at: 2000, turnCompletedAt: 2000 }),
      ],
    });
    const state = firstWinState([bot], record());
    expect(state.done).toBe(false);
    expect(state.status).toBe("needs-input");
    expect(state.detail).toBe("Please attach the CSV and I'll clean it up.");
  });

  it("does not call a plain reply a win: a finished reply with no table is needs-input", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "m-done", role: "bot", text: "Got it, I'll take a look at the file.", at: 2000, turnCompletedAt: 2000 }),
      ],
    });
    const state = firstWinState([bot], record());
    expect(state.done).toBe(false);
    expect(state.status).toBe("needs-input");
  });

  it("is needs-input when the bundled sample could not load, even with no reply", () => {
    const state = firstWinState(
      [makeBot()],
      record({ firstWin: { threadId: "thread-1", templateId: "clean-csv", startedAt: 1000, sampleExpected: true, sampleAttached: false } }),
    );
    expect(state.done).toBe(false);
    expect(state.status).toBe("needs-input");
  });

  it("is failed when the turn ended in an error row", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "m-err", role: "bot", kind: "activity", text: "", at: 2000, tool: { name: "error: rate limited" } }),
      ],
    });
    expect(firstWinState([bot], record()).status).toBe("failed");
  });

  it("a later reply outranks an earlier failure", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "m-err", role: "bot", kind: "activity", text: "", at: 2000, tool: { name: "error: rate limited" } }),
        makeMessage({ id: "m-done", role: "bot", text: TABLE_REPLY, at: 3000, turnCompletedAt: 3000 }),
      ],
    });
    expect(firstWinState([bot], record()).status).toBe("ready");
  });

  it("takes the latest result reply when the bot answered twice", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "m-1", role: "bot", text: TABLE_REPLY, at: 2000, turnCompletedAt: 2000 }),
        makeMessage({ id: "m-2", role: "bot", text: "Second pass, all fixed.\n\n| order_id |\n| --- |\n| 1001 |", at: 3000, turnCompletedAt: 3000 }),
      ],
    });
    const state = firstWinState([bot], record());
    expect(state.status).toBe("ready");
    expect(state.detail).toBe("Second pass, all fixed.");
    expect(state.resultMessageId).toBe("m-2");
  });

  it("a plain finished reply is not a result for any other job: it needs input, even a question", () => {
    const bot = makeBot({
      messages: [makeMessage({ id: "m-done", role: "bot", text: "Shipped. Which feature should I do next?", at: 2000, turnCompletedAt: 2000 })],
    });
    const state = firstWinState([bot], record({ firstWin: { threadId: "thread-1", templateId: "ship-feature", startedAt: 1000 } }));
    expect(state.done).toBe(false);
    expect(state.status).toBe("needs-input");
    expect(state.detail).toBe("Shipped. Which feature should I do next?");
  });

  it("any other job is ready when the bot ends its reply with [done], without showing the marker", () => {
    const bot = makeBot({
      messages: [makeMessage({ id: "m-done", role: "bot", text: "Shipped the feature. [done]", at: 2000, turnCompletedAt: 2000 })],
    });
    const state = firstWinState([bot], record({ firstWin: { threadId: "thread-1", templateId: "ship-feature", startedAt: 1000 } }));
    expect(state.status).toBe("ready");
    expect(state.detail).toBe("Shipped the feature.");
    expect(state.resultMessageId).toBe("m-done");
  });

  it("any other job is needs-input when the bot ends its reply with [needs-input]", () => {
    const bot = makeBot({
      messages: [makeMessage({ id: "m-done", role: "bot", text: "I need the brief before I can scope it. [needs-input]", at: 2000, turnCompletedAt: 2000 })],
    });
    const state = firstWinState([bot], record({ firstWin: { threadId: "thread-1", templateId: "ship-feature", startedAt: 1000 } }));
    expect(state.done).toBe(false);
    expect(state.status).toBe("needs-input");
    expect(state.detail).toBe("I need the brief before I can scope it.");
  });

  it("any other job is ready when the reply carries a table", () => {
    const bot = makeBot({
      messages: [makeMessage({ id: "m-done", role: "bot", text: TABLE_REPLY, at: 2000, turnCompletedAt: 2000 })],
    });
    const state = firstWinState([bot], record({ firstWin: { threadId: "thread-1", templateId: "ship-feature", startedAt: 1000 } }));
    expect(state.status).toBe("ready");
    expect(state.resultMessageId).toBe("m-done");
  });
});

describe("firstWinTemplate", () => {
  it("finds the job the win came from, and nothing without one", () => {
    expect(firstWinTemplate(record())?.id).toBe("clean-csv");
    expect(firstWinTemplate(EMPTY_ONBOARDING)).toBeUndefined();
    expect(firstWinTemplate(record({ firstWin: { threadId: "thread-1", templateId: "no-such-job", startedAt: 1000 } }))).toBeUndefined();
  });
});
