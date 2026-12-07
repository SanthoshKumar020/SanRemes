import { describe, expect, it } from "vitest";
import { parseTopicMentions, promptWithTopicMentions, resolveTopicMentions, topicMentionContextBlock } from "./topic-mentions";

describe("parseTopicMentions", () => {
  it("passes a short list through, trimming titles and dropping repeats", () => {
    expect(parseTopicMentions([
      { threadId: "t1", title: "  First  " },
      { threadId: "t2", title: "Second" },
      { threadId: "t1", title: "First again" },
    ])).toEqual([{ threadId: "t1", title: "First" }, { threadId: "t2", title: "Second" }]);
  });

  it("is undefined when absent", () => {
    expect(parseTopicMentions(undefined)).toBeUndefined();
    expect(parseTopicMentions(null)).toBeUndefined();
  });

  it("is null for a bad shape, a bad id, a blank title, or more than three", () => {
    expect(parseTopicMentions("t1")).toBeNull();
    expect(parseTopicMentions([{ threadId: "t 1", title: "First" }])).toBeNull();
    expect(parseTopicMentions([{ threadId: "t1", title: "   " }])).toBeNull();
    expect(parseTopicMentions([{ threadId: "t1", title: "x".repeat(201) }])).toBeNull();
    expect(parseTopicMentions([
      { threadId: "t1", title: "A" }, { threadId: "t2", title: "B" },
      { threadId: "t3", title: "C" }, { threadId: "t4", title: "D" },
    ])).toBeNull();
  });
});

describe("resolveTopicMentions", () => {
  const topics = [
    { threadId: "t1", title: "Pricing" },
    { threadId: "t2", title: "Launch plan" },
  ];

  it("returns the picked topics the text still @-tags, in text order", () => {
    expect(resolveTopicMentions("compare @Launch plan with @Pricing", topics)).toEqual([
      { threadId: "t2", title: "Launch plan" },
      { threadId: "t1", title: "Pricing" },
    ]);
  });

  it("drops a topic whose @-tag the person deleted", () => {
    expect(resolveTopicMentions("compare with Pricing", topics)).toEqual([]);
  });

  it("attaches both threads when the person picked two that share a title", () => {
    const shared = [
      { threadId: "t1", title: "Pricing" },
      { threadId: "t2", title: "Pricing" },
    ];
    expect(resolveTopicMentions("@Pricing, but the newer one", shared)).toEqual([
      { threadId: "t1", title: "Pricing" },
      { threadId: "t2", title: "Pricing" },
    ]);
  });
});

describe("promptWithTopicMentions", () => {
  it("leaves the text alone with no contexts", () => {
    expect(promptWithTopicMentions("hello", undefined)).toBe("hello");
    expect(promptWithTopicMentions("hello", [])).toBe("hello");
  });

  it("puts each excerpt before the person's words", () => {
    const text = promptWithTopicMentions("what did we decide?", [{ title: "Pricing", excerpt: "You: go with 49\nBee: done" }]);
    expect(text).toBe(`${topicMentionContextBlock("Pricing", "You: go with 49\nBee: done")}\n\nwhat did we decide?`);
  });
});
