import { describe, expect, it } from "vitest";
import type { Message } from "@/state/store";
import {
  currentTaskText,
  lastBotMessage,
  meetingTranscript,
  memberLiveStatus,
  routeMeetingQuestion,
  statusRoundOrder,
  statusRoundPrompt,
  type MeetingGroup,
  type MeetingMember,
} from "./team-meeting";

const group = (patch: Partial<MeetingGroup> = {}): MeetingGroup => ({
  defaultResponder: { kind: "member", botId: "chief" },
  threadId: "room-thread",
  ...patch,
});

const member = (patch: Partial<MeetingMember> & { id: string; name: string }): MeetingMember => ({
  title: "",
  description: "",
  ...patch,
});

const chief = member({ id: "chief", name: "Chief", title: "Chief of staff", chiefOfStaff: true });
const dev = member({ id: "dev", name: "Dev", title: "Developer", description: "Writes code" });
const tester = member({ id: "qa", name: "Tester", title: "QA engineer", description: "Tests builds" });
const docs = member({ id: "docs", name: "Docs", title: "Technical writer", description: "Writes docs" });
const members = [dev, chief, tester, docs];

const textMessage = (patch: Partial<Message> & { id: string }): Message => ({
  kind: "text",
  text: "hello",
  at: 100,
  role: "bot",
  ...patch,
});

describe("routeMeetingQuestion", () => {
  it("sends a named bot the question as written", () => {
    const routed = routeMeetingQuestion("@Tester what broke?", members, group());
    expect(routed?.target?.id).toBe("qa");
    expect(routed).toMatchObject({ addressedText: "@Tester what broke?", viaChief: false });
  });

  it("routes a testing question to the QA bot by topic", () => {
    const routed = routeMeetingQuestion("what is the testing status?", members, group());
    expect(routed?.target?.id).toBe("qa");
    expect(routed).toMatchObject({ addressedText: "@Tester what is the testing status?" });
  });

  it("routes a docs question to the writer by topic", () => {
    const routed = routeMeetingQuestion("is the readme up to date?", members, group());
    expect(routed?.target?.id).toBe("docs");
  });

  it("falls back to the Chief when no topic matches", () => {
    const routed = routeMeetingQuestion("how is the project going?", members, group());
    expect(routed?.target?.id).toBe("chief");
    expect(routed).toMatchObject({ addressedText: "@Chief how is the project going?", viaChief: true });
  });

  it("keeps an explicit @everyone addressed to the room", () => {
    const routed = routeMeetingQuestion("@everyone how is the project going?", members, group());
    expect(routed?.target?.id).toBe("chief");
    expect(routed).toMatchObject({ addressedText: "@everyone how is the project going?" });
  });

  it("reports an ambiguous @-tag instead of guessing", () => {
    const twins = [
      member({ id: "a", name: "Sam" }),
      member({ id: "b", name: "Sam" }),
    ];
    expect(routeMeetingQuestion("@Sam hi", twins, group())).toEqual({ target: null, ambiguous: true });
  });

  it("returns null for an empty question or an empty room", () => {
    expect(routeMeetingQuestion("  ", members, group())).toBeNull();
    expect(routeMeetingQuestion("hi", [], group())).toBeNull();
  });
});

describe("statusRoundOrder", () => {
  it("puts the Chief first and keeps room order after", () => {
    expect(statusRoundOrder(members).map((bot) => bot.id)).toEqual(["chief", "dev", "qa", "docs"]);
  });

  it("keeps room order with no Chief", () => {
    expect(statusRoundOrder([dev, tester]).map((bot) => bot.id)).toEqual(["dev", "qa"]);
  });
});

describe("statusRoundPrompt", () => {
  it("names the bot and asks for a short status", () => {
    expect(statusRoundPrompt(tester)).toContain("@Tester");
  });
});

describe("memberLiveStatus", () => {
  it("reads the room's busy bot, holds, waits and idle from live state only", () => {
    expect(memberLiveStatus(dev, group({ busyBotId: "dev" }))).toBe("working");
    expect(memberLiveStatus(dev, group({ holds: { dev: { held: true } as never } }))).toBe("held");
    expect(memberLiveStatus(dev, group())).toBe("idle");
    expect(memberLiveStatus(member({ id: "w", name: "W", activity: "waiting-on-you" }), group())).toBe("waiting");
    expect(memberLiveStatus(member({ id: "d", name: "D", activity: "dead" }), group())).toBe("unavailable");
  });
});

describe("meetingTranscript", () => {
  it("keeps only text messages from the meeting onward", () => {
    const messages = [
      textMessage({ id: "before", at: 50, text: "old" }),
      textMessage({ id: "during", at: 150, text: "new" }),
      { ...textMessage({ id: "tool", at: 160 }), kind: "activity", text: "" } as Message,
    ];
    expect(meetingTranscript(messages, 100).map((message) => message.id)).toEqual(["during"]);
  });
});

describe("lastBotMessage", () => {
  it("returns the bot's newest text message", () => {
    const messages = [
      textMessage({ id: "one", at: 10, from: { botId: "qa", name: "Tester", color: "green" } }),
      textMessage({ id: "two", at: 20, from: { botId: "dev", name: "Dev", color: "green" } }),
      textMessage({ id: "three", at: 30, from: { botId: "qa", name: "Tester", color: "green" } }),
    ];
    expect(lastBotMessage(messages, "qa")?.id).toBe("three");
    expect(lastBotMessage(messages, "missing")).toBeUndefined();
  });
});

describe("currentTaskText", () => {
  it("reads the room thread's task, then a busy task, never a generic title", () => {
    const busy = { ...dev, tasks: [{ threadId: "other", title: "Fix login", busy: true }] };
    expect(currentTaskText(busy, group())).toBe("Fix login");
    const inRoom = { ...dev, tasks: [
      { threadId: "other", title: "Fix login", busy: true },
      { threadId: "room-thread", title: "Ship the shop" },
    ] };
    expect(currentTaskText(inRoom, group())).toBe("Ship the shop");
    expect(currentTaskText({ ...dev, tasks: [{ threadId: "room-thread", title: "New thread" }] }, group())).toBeUndefined();
    expect(currentTaskText(dev, group())).toBeUndefined();
  });
});
