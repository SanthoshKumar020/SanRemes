import { describe, expect, it } from "vitest";

import { heldInboxRows, type HeldWork } from "./held-inbox-rows.ts";

const lookup = (botId: string, threadId: string) => (botId === "bot-1" ? { botName: "Chief", title: `Chat ${threadId}` } : undefined);

describe("heldInboxRows", () => {
  it("lists parked questions as needs-you ask rows, newest first", () => {
    const parked: HeldWork[] = [
      { id: "a", botId: "bot-1", threadId: "t1", question: "Which file?", createdAt: 100 },
      { id: "b", botId: "bot-1", threadId: "t2", question: "Approve the spend?", createdAt: 200 },
    ];
    const rows = heldInboxRows(parked, lookup);
    expect(rows.map((row) => row.id)).toEqual(["held:b", "held:a"]);
    expect(rows[0]?.kind).toBe("ask");
    expect(rows[0]?.tab).toBe("needs-you");
    expect(rows[0]?.card).toBeUndefined();
    expect(rows[0]?.text).toBe("Approve the spend?");
    expect(rows[0]?.origin?.title).toBe("Chat t2");
  });

  it("skips work with no question, work its requester decides, and work from an unknown bot", () => {
    const parked: HeldWork[] = [
      { id: "a", botId: "bot-1", threadId: "t1", createdAt: 100 },
      { id: "b", botId: "bot-1", threadId: "t1", question: "Decided elsewhere", decide: {}, createdAt: 100 },
      { id: "c", botId: "gone", threadId: "t1", question: "Who?", createdAt: 100 },
    ];
    expect(heldInboxRows(parked, lookup)).toEqual([]);
  });
});
