import { describe, expect, it } from "vitest";

import { getSessionScope, recordSessionIntent, sessionIntent } from "./sessions.ts";

describe("recordSessionIntent", () => {
  it("records the turn text as the thread's intent", () => {
    recordSessionIntent("thread-intent-1", "summarise the inbox");
    expect(sessionIntent("thread-intent-1")).toBe("summarise the inbox");
  });

  it("truncates long intents", () => {
    recordSessionIntent("thread-intent-2", "x".repeat(500));
    expect(sessionIntent("thread-intent-2")?.length).toBe(200);
  });

  it("redacts secrets from the recorded intent", () => {
    recordSessionIntent("thread-intent-3", "use api_key sk-live-1234567890abcdef to fetch");
    const intent = sessionIntent("thread-intent-3") ?? "";
    expect(intent).not.toContain("sk-live-1234567890abcdef");
    expect(intent).toContain("api_key");
  });

  it("keeps threads separate", () => {
    recordSessionIntent("thread-intent-4", "first");
    recordSessionIntent("thread-intent-5", "second");
    expect(sessionIntent("thread-intent-4")).toBe("first");
    expect(sessionIntent("thread-intent-5")).toBe("second");
    expect(getSessionScope("thread-intent-unknown")).toBeUndefined();
  });
});
