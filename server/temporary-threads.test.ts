import { describe, expect, it } from "vitest";

import { TemporaryThreads, __resetTemporaryThreadsForTests, clearTemporaryThread, isTemporaryThread, markThreadTemporary, temporaryThreadIdsForBot } from "./temporary-threads.ts";

describe("TemporaryThreads", () => {
  it("marks, reports and clears a thread", () => {
    const registry = new TemporaryThreads();
    expect(registry.has("thread-1")).toBe(false);
    registry.mark("thread-1", "bot-1");
    expect(registry.has("thread-1")).toBe(true);
    expect(registry.ids()).toEqual(["thread-1"]);
    expect(registry.idsForBot("bot-1")).toEqual(["thread-1"]);
    expect(registry.idsForBot("bot-2")).toEqual([]);
    registry.clear("thread-1");
    expect(registry.has("thread-1")).toBe(false);
  });

  it("lives only in memory: a fresh instance knows nothing", () => {
    const first = new TemporaryThreads();
    first.mark("thread-2", "bot-1");
    expect(new TemporaryThreads().has("thread-2")).toBe(false);
    expect(new TemporaryThreads().ids()).toEqual([]);
  });

  it("marks through the module functions and resets for tests", () => {
    __resetTemporaryThreadsForTests();
    expect(isTemporaryThread("thread-3")).toBe(false);
    markThreadTemporary("thread-3", "bot-1");
    expect(isTemporaryThread("thread-3")).toBe(true);
    expect(temporaryThreadIdsForBot("bot-1")).toEqual(["thread-3"]);
    clearTemporaryThread("thread-3");
    expect(isTemporaryThread("thread-3")).toBe(false);
    __resetTemporaryThreadsForTests();
  });
});
