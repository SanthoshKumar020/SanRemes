import { describe, expect, it } from "vitest";

import { APPROVAL_TTL_MS } from "../host/approval-expiry.ts";
import { clearSessionGrants, clearSessionScope, getSessionScope, grantSessionGrant, recordSessionIntent, sessionGrantApplies, sessionIntent } from "./sessions.ts";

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

describe("session grants", () => {
  it("applies within the session and not after it ends", () => {
    grantSessionGrant("thread-grant-1", "tool-class:shell", 1_000);
    expect(sessionGrantApplies("thread-grant-1", "tool-class:shell", 1_000 + APPROVAL_TTL_MS - 1)).toBe(true);
    expect(sessionGrantApplies("thread-grant-1", "tool-class:shell", 1_000 + APPROVAL_TTL_MS)).toBe(false);
  });

  it("keeps threads and classes separate, and applies to nothing never granted", () => {
    grantSessionGrant("thread-grant-2", "tool-class:shell", 1_000);
    expect(sessionGrantApplies("thread-grant-2", "tool-class:file-write", 1_000)).toBe(false);
    expect(sessionGrantApplies("thread-grant-other", "tool-class:shell", 1_000)).toBe(false);
    expect(sessionGrantApplies("thread-grant-2", null, 1_000)).toBe(false);
    expect(sessionGrantApplies(undefined, "tool-class:shell", 1_000)).toBe(false);
  });

  it("drops a grant when the session is cleared, and with its scope", () => {
    grantSessionGrant("thread-grant-3", "tool-class:network", 1_000);
    clearSessionGrants("thread-grant-3");
    expect(sessionGrantApplies("thread-grant-3", "tool-class:network", 1_000)).toBe(false);
    grantSessionGrant("thread-grant-4", "tool-class:network", 1_000);
    recordSessionIntent("thread-grant-4", "check the inbox");
    clearSessionScope("thread-grant-4");
    expect(sessionGrantApplies("thread-grant-4", "tool-class:network", 1_000)).toBe(false);
    expect(sessionIntent("thread-grant-4")).toBeUndefined();
  });
});
