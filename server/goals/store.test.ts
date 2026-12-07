import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { GoalsStore } from "./store.ts";

describe("GoalsStore", () => {
  let dir: string;
  let store: GoalsStore;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "goals-store-"));
    store = new GoalsStore({ dataDir: dir });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("creates, lists and updates one bot's goals, per goal", () => {
    expect(store.list("b1")).toEqual([]);
    const created = store.create("b1", { title: "Ship the report" });
    expect(created).toMatchObject({ title: "Ship the report", status: "active" });
    expect(typeof created!.id).toBe("string");
    const done = store.update("b1", created!.id, { status: "done" });
    expect(done).toMatchObject({ id: created!.id, status: "done", title: "Ship the report" });
    expect(store.list("b1")).toEqual([done]);
    expect(store.list("b2")).toEqual([]);
  });

  it("refuses a goal with no title, a bad status, or an unknown id", () => {
    expect(store.create("b1", {})).toBeUndefined();
    expect(store.create("b1", { title: "  " })).toBeUndefined();
    expect(store.create("b1", { title: "x", status: "soon" })).toBeUndefined();
    const created = store.create("b1", { title: "x" })!;
    expect(store.update("b1", "nope", { status: "done" })).toBeUndefined();
    expect(store.update("b1", created.id, { status: "soon" })).toBeUndefined();
    expect(store.update("b1", created.id, { title: "  " })).toBeUndefined();
  });

  it("round-trips through a second store on the same file", () => {
    const created = store.create("b1", { title: "x", description: "why" })!;
    const again = new GoalsStore({ dataDir: dir });
    expect(again.list("b1")).toEqual([created]);
  });

  it("keeps a sustained goal's thread, run and recap, and finds the thread's active one", () => {
    const created = store.create("b1", { title: "Review the tests", threadId: "t1", runId: "run-1" })!;
    expect(created).toMatchObject({ threadId: "t1", runId: "run-1" });
    expect(store.activeForThread("b1", "t1")).toMatchObject({ id: created.id });
    expect(store.activeForThread("b1", "t2")).toBeUndefined();
    const done = store.complete("b1", created.id, "Done: two cases added.");
    expect(done).toMatchObject({ status: "done", recap: "Done: two cases added." });
    expect(store.activeForThread("b1", "t1")).toBeUndefined();
    expect(store.update("b1", created.id, { recap: "Edited recap." })).toMatchObject({ recap: "Edited recap." });
  });

  it("a second store sees a goal another store wrote after it first read", () => {
    const first = new GoalsStore({ dataDir: dir });
    expect(first.list("b1")).toEqual([]);
    store.create("b1", { title: "written by the second store" });
    expect(first.list("b1")).toMatchObject([{ title: "written by the second store" }]);
  });

  it("refuses a sustained goal with a blank thread or run id", () => {
    expect(store.create("b1", { title: "x", threadId: "  " })).toBeUndefined();
    expect(store.create("b1", { title: "x", runId: 42 })).toBeUndefined();
  });
});
