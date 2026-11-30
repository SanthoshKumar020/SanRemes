import { mkdirSync, rmSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { DATA_DIR } from "./config.ts";
import { closeMessageDb, closeMessageSearch, insertMessage, searchMessages, searchMessagesAsync } from "./message-db.ts";

beforeEach(async () => {
  await closeMessageSearch();
  closeMessageDb();
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });
  insertMessage("t-a", { id: "m1", at: 1000, role: "user", kind: "text", text: "hello from a user" });
  insertMessage("t-a", { id: "m2", at: 2000, role: "bot", kind: "text", text: "hello back from a bot" });
  insertMessage("t-b", { id: "m3", at: 3000, role: "bot", kind: "text", text: "hello from another bot" });
  insertMessage("t-b", { id: "m4", at: 4000, role: "bot", kind: "activity", tool: { name: "Run hello step", ok: true } });
  insertMessage("t-a", { id: "m5", at: 5000, role: "user", kind: "text", text: "hello again from a user" });
});
afterEach(async () => { await closeMessageSearch(); closeMessageDb(); });

const ids = (hits: Array<{ messageId: string }>) => hits.map((hit) => hit.messageId);

describe("server-side search filters", () => {
  it("narrows by chat threads, date, role and kind in the database, not the hits in hand", () => {
    expect(ids(searchMessages("hello"))).toEqual(["m5", "m4", "m3", "m2", "m1"]);
    expect(ids(searchMessages("hello", 40, undefined, { threadIds: ["t-b"] }))).toEqual(["m4", "m3"]);
    expect(ids(searchMessages("hello", 40, undefined, { since: 2500 }))).toEqual(["m5", "m4", "m3"]);
    expect(ids(searchMessages("hello", 40, undefined, { role: "user" }))).toEqual(["m5", "m1"]);
    expect(ids(searchMessages("hello", 40, undefined, { role: "bot", kind: "text" }))).toEqual(["m3", "m2"]);
    expect(ids(searchMessages("hello", 40, undefined, { kind: "activity" }))).toEqual(["m4"]);
    expect(ids(searchMessages("hello", 40, undefined, { threadIds: ["t-a"], since: 2500 }))).toEqual(["m5"]);
  });

  it("applies the same filters through the worker", async () => {
    expect(ids(await searchMessagesAsync("hello", 40, undefined, { threadIds: ["t-b"], kind: "activity" }))).toEqual(["m4"]);
    expect(await searchMessagesAsync("hello", 40, undefined, { since: 2500 })).toEqual(searchMessages("hello", 40, undefined, { since: 2500 }));
  });

  it("keeps the single-thread scope when both a thread and filters are given", () => {
    expect(ids(searchMessages("hello", 40, "t-a", { role: "bot" }))).toEqual(["m2"]);
  });
});
