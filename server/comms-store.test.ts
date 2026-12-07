import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { CommsStore } from "./comms-store.ts";

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "sanremes-comms-store-"));
  return { dir, store: new CommsStore({ dataDir: dir, now: () => 1000 }) };
}

describe("comms store", () => {
  it("creates an inbox, rules, and routes a recorded message", () => {
    const { store } = fixture();
    const inbox = store.createInbox("c1", { name: "Support", addresses: ["support@example.com"] });
    expect("error" in inbox).toBe(false);
    if ("error" in inbox) throw new Error(inbox.error);
    const rule = store.addRule(inbox.id, { address: "support@example.com", departmentId: "d1", departmentName: "Support" });
    expect("error" in rule).toBe(false);
    const message = store.recordMessage(
      inbox.id,
      { from: "a@b.com", to: "support@example.com", subject: "Help", text: "order late", source: "manual-test" },
      { departmentId: "d1", departmentName: "Support" },
    );
    expect("error" in message).toBe(false);
    if ("error" in message) throw new Error(message.error);
    expect(message.routed).toBe(true);
    expect(message.departmentName).toBe("Support");
    expect(message.source).toBe("manual-test");
    expect(store.listMessages(inbox.id)).toHaveLength(1);
    expect(store.listInboxes("c1")).toHaveLength(1);
    expect(store.listInboxes("other")).toHaveLength(0);
  });

  it("rejects a bad inbox address and an empty rule", () => {
    const { store } = fixture();
    expect(store.createInbox("c1", { name: "Bad", addresses: ["not-an-address"] })).toEqual({ error: "addresses must be email addresses like support@example.com" });
    expect(store.addRule("i1", { departmentId: "d1", departmentName: "Support" })).toEqual({ error: "a rule needs an address or a keyword" });
  });

  it("runs a draft from draft to approved to sent, and refuses to change a sent draft", () => {
    const { store } = fixture();
    const draft = store.createDraft("i1", { to: "a@b.com", subject: "Re: Help", text: "We are on it." });
    expect("error" in draft).toBe(false);
    if ("error" in draft) throw new Error(draft.error);
    expect(draft.status).toBe("draft");
    const approved = store.setDraftStatus("i1", draft.id, "approved");
    expect("error" in approved).toBe(false);
    if ("error" in approved) throw new Error(approved.error);
    expect(approved.status).toBe("approved");
    const sent = store.setDraftStatus("i1", draft.id, "sent", { sentMessageId: "m1" });
    expect("error" in sent).toBe(false);
    if ("error" in sent) throw new Error(sent.error);
    expect(sent.status).toBe("sent");
    expect(sent.sentMessageId).toBe("m1");
    expect(store.setDraftStatus("i1", draft.id, "draft")).toEqual({ error: "a sent draft cannot change" });
  });

  it("keeps chat rooms per department and their messages", () => {
    const { store } = fixture();
    const room = store.createRoom("c1", { name: "Support room", departmentId: "d1", departmentName: "Support" });
    expect("error" in room).toBe(false);
    if ("error" in room) throw new Error(room.error);
    const posted = store.postRoomMessage(room.id, { author: "Founder", text: "Morning — triage first." });
    expect("error" in posted).toBe(false);
    expect(store.listRoomMessages(room.id)).toHaveLength(1);
    expect(store.listRooms("c1")[0]?.departmentName).toBe("Support");
  });

  it("records meetings and their notes", () => {
    const { store } = fixture();
    const meeting = store.createMeeting("c1", { title: "Demo", platform: "jitsi", url: "https://meet.jit.si/demo-abc" });
    expect("error" in meeting).toBe(false);
    if ("error" in meeting) throw new Error(meeting.error);
    const noted = store.setMeetingNotes("c1", meeting.id, "Decided: ship Friday.");
    expect("error" in noted).toBe(false);
    if ("error" in noted) throw new Error(noted.error);
    expect(noted.notes).toBe("Decided: ship Friday.");
    expect(store.listMeetings("c1")).toHaveLength(1);
  });

  it("drafts phone scripts without ever storing a number", () => {
    const { store } = fixture();
    const draft = store.createPhoneDraft("c1", { kind: "call-script", toName: "Priya", text: "Hi Priya, your order is ready." });
    expect("error" in draft).toBe(false);
    if ("error" in draft) throw new Error(draft.error);
    expect(draft.kind).toBe("call-script");
    expect("number" in draft).toBe(false);
    expect(store.listPhoneDrafts("c1")).toHaveLength(1);
  });
});
