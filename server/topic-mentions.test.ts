import { describe, expect, it } from "vitest";
import { resolveTopicMentionContexts } from "./topic-mentions.ts";

const messages = [
  { role: "user" as const, kind: "text", text: "what does it cost?" },
  { role: "bot" as const, kind: "text", text: "49 a month" },
  { role: "bot" as const, kind: "activity", text: "thinking" },
  { role: "user" as const, kind: "text", text: "go with it" },
  { role: "bot" as const, kind: "text", text: "done" },
];

const deps = {
  botId: "B",
  botName: "Bee",
  mentions: [{ threadId: "t1", title: "Pricing" }],
  taskByThread: (botId: string, threadId: string) => botId === "B" && threadId === "t1" ? { title: "Pricing" } : undefined,
  messagesFor: (threadId: string) => threadId === "t1" ? messages : [],
};

describe("resolveTopicMentionContexts", () => {
  it("reads the mentioned thread's recent lines, skipping non-text rows", () => {
    expect(resolveTopicMentionContexts(deps)).toEqual([{
      title: "Pricing",
      excerpt: "You: what does it cost?\nBee: 49 a month\nYou: go with it\nBee: done",
    }]);
  });

  it("skips a mention of another bot's thread", () => {
    expect(resolveTopicMentionContexts({ ...deps, mentions: [{ threadId: "t2", title: "Other" }] })).toEqual([]);
  });

  it("skips a thread with no text to quote", () => {
    expect(resolveTopicMentionContexts({
      ...deps,
      messagesFor: () => [{ role: "bot" as const, kind: "activity", text: "thinking" }],
    })).toEqual([]);
  });

  it("keeps at most eight lines", () => {
    const many = Array.from({ length: 12 }, (_, index) => ({ role: "user" as const, kind: "text", text: `line ${index}` }));
    const contexts = resolveTopicMentionContexts({ ...deps, messagesFor: () => many });
    expect(contexts[0]!.excerpt.split("\n")).toHaveLength(8);
    expect(contexts[0]!.excerpt).toContain("line 11");
    expect(contexts[0]!.excerpt).not.toContain("line 3");
  });

  it("uses the thread's own title over the title the person saw", () => {
    expect(resolveTopicMentionContexts({
      ...deps,
      mentions: [{ threadId: "t1", title: "Stale name" }],
    })[0]!.title).toBe("Pricing");
  });
});
