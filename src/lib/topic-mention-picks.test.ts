import { describe, expect, it } from "vitest";
import { restoreTopicMentionPicks, topicMentionPicksFor } from "./topic-mention-picks";

describe("topicMentionPicksFor", () => {
  it("sends the picked conversations the text still @-tags", () => {
    const picks = topicMentionPicksFor("draft-a");
    picks.pick({ threadId: "t1", title: "Pricing" });
    picks.pick({ threadId: "t2", title: "Launch plan" });
    expect(picks.ids("compare @Pricing with @Launch plan")).toEqual([
      { threadId: "t1", title: "Pricing" },
      { threadId: "t2", title: "Launch plan" },
    ]);
  });

  it("drops a conversation whose @-tag the person deleted", () => {
    const picks = topicMentionPicksFor("draft-b");
    picks.pick({ threadId: "t1", title: "Pricing" });
    expect(picks.ids("compare with the other one")).toEqual([]);
  });

  it("never picks the same conversation twice", () => {
    const picks = topicMentionPicksFor("draft-c");
    picks.pick({ threadId: "t1", title: "Pricing" });
    picks.pick({ threadId: "t1", title: "Pricing" });
    expect(picks.ids("@Pricing")).toEqual([{ threadId: "t1", title: "Pricing" }]);
  });

  it("restores a failed send's conversations", () => {
    const picks = topicMentionPicksFor("draft-d");
    restoreTopicMentionPicks("draft-d", [{ threadId: "t1", title: "Pricing" }]);
    expect(picks.ids("@Pricing, what did we decide?")).toEqual([{ threadId: "t1", title: "Pricing" }]);
  });

  it("clears the picks when the draft is sent", () => {
    const picks = topicMentionPicksFor("draft-e");
    picks.pick({ threadId: "t1", title: "Pricing" });
    picks.clear();
    expect(picks.ids("@Pricing")).toEqual([]);
  });
});
