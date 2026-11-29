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
});
