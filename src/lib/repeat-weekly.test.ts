import { describe, expect, it } from "vitest";

import { toLocalTimeInput } from "@/lib/routine-calendar";
import { promptForShelfEntry, weeklyRoutineInput } from "@/lib/repeat-weekly";
import type { ShelfEntry } from "@/lib/results-shelf";
import type { Bot, Message } from "@/state/store";

const message = (over: Partial<Message> & { id: string }): Message => ({
  role: "bot", kind: "text", at: 1, ...over,
} as unknown as Message);
const bot = (over: Partial<Bot> & { id: string; threadId: string }): Bot => ({
  name: "Ada", messages: [], tasks: [], hidden: false, ...over,
} as unknown as Bot);
const entry = (over: Partial<ShelfEntry> = {}): ShelfEntry => ({
  id: "table:m2", kind: "table", title: "Weekly sales", detail: "Ada",
  botId: "bot-1", threadId: "t1", messageId: "m2", at: Date.UTC(2026, 10, 30, 9, 30),
  tableText: "| a |\n| --- |\n| 1 |", ...over,
});

describe("promptForShelfEntry", () => {
  it("takes the nearest user message before the result", () => {
    const bots = [bot({
      id: "bot-1", threadId: "t1",
      messages: [
        message({ id: "m0", role: "user", text: "older ask" }),
        message({ id: "m1", role: "user", text: "tidy the sales table" }),
        message({ id: "m2", at: 200, text: "| a |\n| --- |\n| 1 |" }),
        message({ id: "m3", role: "user", text: "after the result" }),
      ],
    })];
    expect(promptForShelfEntry(entry(), bots)).toBe("tidy the sales table");
  });

  it("skips bot messages and blank user messages on the way back", () => {
    const bots = [bot({
      id: "bot-1", threadId: "t1",
      messages: [
        message({ id: "m1", role: "user", text: "tidy the sales table" }),
        message({ id: "m1b", role: "user", text: "   " }),
        message({ id: "m2", at: 200, text: "| a |" }),
      ],
    })];
    expect(promptForShelfEntry(entry(), bots)).toBe("tidy the sales table");
  });

  it("returns null when the result has no earlier user message", () => {
    const bots = [bot({ id: "bot-1", threadId: "t1", messages: [message({ id: "m2", at: 200, text: "| a |" })] })];
    expect(promptForShelfEntry(entry(), bots)).toBeNull();
  });

  it("returns null when the result is not in the bot's current thread", () => {
    const bots = [bot({ id: "bot-1", threadId: "other", messages: [message({ id: "m1", role: "user", text: "ask" }), message({ id: "m2", at: 200 })] })];
    expect(promptForShelfEntry(entry(), bots)).toBeNull();
  });
});

describe("weeklyRoutineInput", () => {
  it("repeats on the result's weekday and time, in the result's thread", () => {
    const input = weeklyRoutineInput(entry(), "tidy the sales table");
    expect(input).toMatchObject({
      name: "Weekly sales",
      prompt: "tidy the sales table",
      target: "bot",
      botId: "bot-1",
      enabled: true,
      continuity: true,
      resultsThreadId: "t1",
    });
    expect(input.schedule).toEqual({
      type: "daily",
      time: toLocalTimeInput(entry().at),
      weekdays: [new Date(entry().at).getDay()],
    });
  });

  it("keeps the name and prompt inside the server's limits", () => {
    const input = weeklyRoutineInput(entry({ title: "x".repeat(200) }), `  ${"y".repeat(30_000)}  `);
    expect(input.name).toHaveLength(80);
    expect(input.prompt).toHaveLength(20_000);
  });
});
