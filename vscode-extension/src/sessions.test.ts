import assert from "node:assert/strict";
import test from "node:test";
import { SessionStore, sessionTitle, type SessionRecord, type SessionStoreShape } from "./sessions";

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
