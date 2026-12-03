import { describe, expect, it } from "vitest";

import { buildRoomHandoffText, handoffQueue } from "./room-handoff";

const members = [
  { id: "scout", name: "Scout" },
  { id: "scribe", name: "Scribe" },
];

const user = (id: string, text: string, at: number) => ({ id, role: "user" as const, text, at });
const bot = (id: string, botId: string, at: number) => ({ id, role: "bot" as const, text: "Done.", at, from: { botId, name: botId, color: "green" as const } });

describe("buildRoomHandoffText", () => {
  it("names the recipient, carries the note, and quotes the message it carries on from", () => {
    expect(buildRoomHandoffText({ recipientName: "Scout", note: "Draft is done, review remains.", context: "Review the draft" }))
      .toBe("@Scout\nHandoff: Draft is done, review remains.\nFrom: \"Review the draft\"");
  });

  it("leaves the context line off when there is nothing to carry on from", () => {
    expect(buildRoomHandoffText({ recipientName: "Scout", note: "Take it from here.", context: "  " }))
      .toBe("@Scout\nHandoff: Take it from here.");
  });
});

describe("handoffQueue", () => {
  it("waits until the named bot replies in the same thread", () => {
    const messages = [
      user("u1", "Review the draft", 1),
      user("h1", buildRoomHandoffText({ recipientName: "Scout", note: "Draft is done, review remains.", context: "Review the draft" }), 2),
      bot("b1", "scribe", 3),
      bot("b2", "scout", 4),
    ];
    expect(handoffQueue(messages, members)).toEqual([{
      id: "h1", toBotId: "scout", toName: "Scout", note: "Draft is done, review remains.",
      context: "Review the draft", at: 2, state: "accepted",
    }]);
  });

  it("stays waiting while only other bots reply, and ignores plain messages", () => {
    const messages = [
      user("h1", buildRoomHandoffText({ recipientName: "Scribe", note: "Summarise this.", context: "" }), 1),
      bot("b1", "scout", 2),
      user("u2", "@Scribe please look at this when you can", 3),
    ];
    const queue = handoffQueue(messages, members);
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ toBotId: "scribe", state: "waiting", note: "Summarise this." });
  });

  it("skips a handoff naming someone who is not a member", () => {
    const messages = [user("h1", "@Stranger\nHandoff: Take this.", 1)];
    expect(handoffQueue(messages, members)).toEqual([]);
  });
});
