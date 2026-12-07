import { describe, expect, it } from "vitest";

import { isTemporaryThread, temporaryThreadIdsOf } from "./temporary-threads.ts";

describe("temporary threads", () => {
  it("reads temporaryThreadIds off the bot and matches by thread", () => {
    const bot = { temporaryThreadIds: ["thread-1", "thread-2"] };
    expect([...temporaryThreadIdsOf(bot)]).toEqual(["thread-1", "thread-2"]);
    expect(isTemporaryThread(bot, "thread-1")).toBe(true);
    expect(isTemporaryThread(bot, "thread-3")).toBe(false);
    expect(isTemporaryThread({}, "thread-1")).toBe(false);
    expect(isTemporaryThread(null, "thread-1")).toBe(false);
    expect(temporaryThreadIdsOf({ temporaryThreadIds: "not-an-array" }).size).toBe(0);
  });
});
