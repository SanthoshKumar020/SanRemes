import assert from "node:assert/strict";
import test from "node:test";
import { SessionStore, listSessionTabs, newSessionRecord, sessionTab, sessionTitle, type SessionRecord, type SessionStoreShape } from "./sessions";

function memoryStore(): SessionStoreShape & { values: Map<string, unknown> } {
  const values = new Map<string, unknown>();
  return {
    values,
    get: (key: string) => values.get(key),
    update: async (key: string, value: unknown) => {
      values.set(key, value);
    },
  };
}

function record(threadId: string, text: string): SessionRecord {
  return { threadId, title: "", updatedAt: 1, entries: [{ role: "user", text }] };
}

test("sessionTitle uses the first user message, truncated", () => {
  assert.equal(sessionTitle([{ role: "user", text: "fix the login" }]), "fix the login");
  assert.equal(sessionTitle([{ role: "bot", text: "hi" }]), "New chat");
  assert.equal(sessionTitle(record("t", "x".repeat(100)).entries), `${"x".repeat(57)}…`);
});

test("SessionStore saves, lists newest first, and caps the list", async () => {
  const backing = memoryStore();
  const store = new SessionStore(backing);
  await store.save(record("t1", "first"));
  await store.save(record("t2", "second"));
  await store.save(record("t1", "first again"));
  const listed = store.list();
  assert.equal(listed.length, 2);
  assert.equal(listed[0].threadId, "t1");
  assert.equal(listed[0].title, "first again");
  assert.equal(listed[1].threadId, "t2");
  await store.remove("t1");
  assert.deepEqual(store.list().map((item) => item.threadId), ["t2"]);
});

test("SessionStore caps entries per session", async () => {
  const backing = memoryStore();
  const store = new SessionStore(backing);
  const entries = Array.from({ length: 250 }, (_, i) => ({ role: "user" as const, text: `m${i}` }));
  await store.save({ threadId: "t", title: "big", updatedAt: 1, entries });
  assert.equal(store.list()[0].entries.length, 200);
  assert.equal(store.list()[0].entries[0].text, "m50");
});

test("session tabs carry id, title, updatedAt and mode tag, newest first", () => {
  const tabs = listSessionTabs([
    { threadId: "t1", botId: "direct:groq:chat", title: "first", updatedAt: 10, entries: [] },
    { threadId: "t2", botId: "direct:copilot:build", title: "second", updatedAt: 30, entries: [] },
    { threadId: "t3", title: "untagged", updatedAt: 20, entries: [] },
  ]);
  assert.deepEqual(tabs, [
    { id: "t2", title: "second", updatedAt: 30, modeTag: "direct:copilot:build" },
    { id: "t3", title: "untagged", updatedAt: 20, modeTag: "untagged" },
    { id: "t1", title: "first", updatedAt: 10, modeTag: "direct:groq:chat" },
  ]);
  assert.equal(sessionTab({ threadId: "t", botId: "direct:copilot:chat", title: "", updatedAt: 1, entries: [{ role: "user", text: "hello" }] }).title, "hello");
});

test("SessionStore renames, closes and switches tabs", async () => {
  const backing = memoryStore();
  const store = new SessionStore(backing);
  await store.save({ ...record("t1", "first"), botId: "direct:groq:chat", updatedAt: 10 });
  await store.save({ ...record("t2", "second"), botId: "direct:copilot:chat", updatedAt: 20 });
  assert.deepEqual(store.listTabs().map((tab) => tab.id), ["t2", "t1"]);
  await store.rename("t1", "renamed");
  assert.equal(store.listTabs().find((tab) => tab.id === "t1")?.title, "renamed");
  assert.equal(store.switchTo("t2")?.threadId, "t2");
  assert.equal(store.switchTo("gone"), undefined);
  await store.close("t2");
  assert.deepEqual(store.listTabs().map((tab) => tab.id), ["t1"]);
});

test("newSessionRecord files a fresh tab under the current mode tag", () => {
  const record = newSessionRecord("t9", "direct:copilot:plan");
  assert.equal(record.threadId, "t9");
  assert.equal(record.botId, "direct:copilot:plan");
  assert.equal(record.title, "New chat");
  assert.deepEqual(record.entries, []);
});
