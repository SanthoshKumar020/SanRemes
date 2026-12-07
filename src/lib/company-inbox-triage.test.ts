import { describe, expect, it } from "vitest";
import type { CompanyInboxView } from "../../shared/company-cockpit.ts";
import { handleTriageKey, triageInitial } from "./company-inbox-triage.ts";

const inbox = (overrides: Partial<CompanyInboxView> = {}): CompanyInboxView => ({
  companyId: "co-1",
  priority: [
    { id: "draft:1:d1", kind: "approval", title: "Approve: Follow-up reminder", detail: "Drafted for a patient.", at: 3000, unread: true, canApprove: true, canSnooze: true },
    { id: "message:1:m1", kind: "message", title: "Do you take walk-ins?", detail: "Not routed yet.", at: 2000, unread: true, canApprove: false, canSnooze: true },
    { id: "blocked:d1", kind: "blocked", title: "Finance is blocked", detail: "Waiting on the bank.", at: 1000, unread: true, canApprove: false, canSnooze: true },
  ],
  other: [
    { id: "message:1:m2", kind: "message", title: "Thanks!", detail: "Routed.", at: 500, unread: false, canApprove: false, canSnooze: true },
  ],
  counts: { priority: 3, other: 1, snoozed: 0, done: 0 },
  ...overrides,
});

describe("company inbox triage keys", () => {
  it("J/K move the selection down and up", () => {
    const state = triageInitial(inbox());
    expect(state.selectedId).toBe("draft:1:d1");
    const down = handleTriageKey(state, "j").state;
    expect(down.selectedId).toBe("message:1:m1");
    const up = handleTriageKey(down, "k").state;
    expect(up.selectedId).toBe("draft:1:d1");
    const top = handleTriageKey(up, "k").state;
    expect(top.selectedId).toBe("draft:1:d1");
  });

  it("U toggles read on the selected row", () => {
    const state = triageInitial(inbox());
    expect(state.unreadIds).toContain("draft:1:d1");
    const read = handleTriageKey(state, "u").state;
    expect(read.unreadIds).not.toContain("draft:1:d1");
    const unread = handleTriageKey(read, "u").state;
    expect(unread.unreadIds).toContain("draft:1:d1");
  });

  it("H snoozes the selected row and moves on", () => {
    const state = triageInitial(inbox());
    const result = handleTriageKey(state, "h");
    expect(result.action).toEqual({ type: "snooze", itemId: "draft:1:d1" });
    expect(result.state.selectedId).toBe("message:1:m1");
  });

  it("Backspace marks the selected row done and moves on", () => {
    const state = triageInitial(inbox());
    const result = handleTriageKey(state, "Backspace");
    expect(result.action).toEqual({ type: "done", itemId: "draft:1:d1" });
    expect(result.state.selectedId).toBe("message:1:m1");
  });

  it("A approves only an approval row", () => {
    const state = triageInitial(inbox());
    expect(handleTriageKey(state, "a").action).toEqual({ type: "approve", itemId: "draft:1:d1" });
    const onMessage = handleTriageKey(handleTriageKey(state, "j").state, "a");
    expect(onMessage.action).toBeUndefined();
  });

  it("an empty inbox has no selection and no action", () => {
    const state = triageInitial(inbox({ priority: [], other: [] }));
    expect(state.selectedId).toBeNull();
    expect(handleTriageKey(state, "j").state.selectedId).toBeNull();
    expect(handleTriageKey(state, "a").action).toBeUndefined();
  });
});
