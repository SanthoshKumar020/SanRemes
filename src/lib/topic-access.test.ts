import { describe, expect, it } from "vitest";

import { TOPIC_ACCESS_MODES, isTopicAccessMode, topicAccessLabelKey } from "./topic-access";

describe("isTopicAccessMode", () => {
  it("accepts only the two modes the route accepts", () => {
    for (const mode of ["full", "restricted"]) expect(isTopicAccessMode(mode)).toBe(true);
    for (const value of ["", "ask", "read-only", null, undefined, 3]) expect(isTopicAccessMode(value)).toBe(false);
    expect(TOPIC_ACCESS_MODES).toEqual(["full", "restricted"]);
  });
});

describe("topicAccessLabelKey", () => {
  it("names each mode for the menu", () => {
    expect(topicAccessLabelKey("full")).toBe("chat.topicAccess.full");
    expect(topicAccessLabelKey("restricted")).toBe("chat.topicAccess.restricted");
  });
});
