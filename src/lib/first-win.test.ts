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

describe("firstWinState", () => {
  it("has not started without a record or a first win", () => {
    expect(firstWinState([], undefined)).toEqual({ started: false, done: false, detail: "", botId: null, templateId: null });
    expect(firstWinState([], EMPTY_ONBOARDING)).toEqual({ started: false, done: false, detail: "", botId: null, templateId: null });
  });

  it("started without the bot's chat, or without a reply in it", () => {
    expect(firstWinState([], record())).toEqual({ started: true, done: false, detail: "", botId: null, templateId: "clean-csv" });
    expect(firstWinState([makeBot()], record())).toEqual({ started: true, done: false, detail: "", botId: "bot-1", templateId: "clean-csv" });
  });

  it("ignores replies that finished before the job started, or never finished", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "m-old", role: "bot", text: "An old reply.", at: 900, turnCompletedAt: 900 }),
        makeMessage({ id: "m-open", role: "bot", text: "Still going.", at: 2000 }),
      ],
    });
    expect(firstWinState([bot], record())).toEqual({ started: true, done: false, detail: "", botId: "bot-1", templateId: "clean-csv" });
  });

  it("ignores the person's own messages", () => {
    const bot = makeBot({ messages: [makeMessage({ id: "m-user", role: "user", text: "Clean it up.", at: 2000, turnCompletedAt: 2000 })] });
    expect(firstWinState([bot], record()).done).toBe(false);
  });

  it("is done once the job's chat has a finished bot reply, with that reply's first line", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "m-user", role: "user", text: "Clean it up.", at: 1500 }),
        makeMessage({ id: "m-done", role: "bot", text: "Here's your tidy table.\nEleven unique orders.", at: 2000, turnCompletedAt: 2000 }),
      ],
    });
    expect(firstWinState([bot], record())).toEqual({ started: true, done: true, detail: "Here's your tidy table.", botId: "bot-1", templateId: "clean-csv" });
  });

  it("takes the latest finished reply when the bot answered twice", () => {
    const bot = makeBot({
      messages: [
        makeMessage({ id: "m-1", role: "bot", text: "First pass.", at: 2000, turnCompletedAt: 2000 }),
        makeMessage({ id: "m-2", role: "bot", text: "Second pass, all fixed.", at: 3000, turnCompletedAt: 3000 }),
      ],
    });
    expect(firstWinState([bot], record()).detail).toBe("Second pass, all fixed.");
  });
});

describe("firstWinTemplate", () => {
  it("finds the job the win came from, and nothing without one", () => {
    expect(firstWinTemplate(record())?.id).toBe("clean-csv");
    expect(firstWinTemplate(EMPTY_ONBOARDING)).toBeUndefined();
    expect(firstWinTemplate(record({ firstWin: { threadId: "thread-1", templateId: "no-such-job", startedAt: 1000 } }))).toBeUndefined();
  });
});
