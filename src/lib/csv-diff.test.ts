import { describe, expect, it } from "vitest";

import { parseTableFile } from "./table-data";
import { acceptAllCsvDiff, buildCsvTable, diffCsvTables, undoAllCsvDiff } from "./csv-diff";

const BEFORE = parseTableFile("name,amount,note\nAlice, 100 ,  hello \nBob,200,\nCarol,300,ok\n", ",");
const AFTER = parseTableFile("name,amount,note\nAlice,100,hello\nBob,200,filled\nDave,400,new\n", ",");

describe("diffCsvTables", () => {
  it("marks changed, added and removed cells and rows", () => {
    const diff = diffCsvTables(BEFORE, AFTER);
    expect(diff.changedCells).toBe(6);
    expect(diff.addedRows).toBe(0);
    expect(diff.removedRows).toBe(0);
    expect(diff.rows[0]![1]!.status).toBe("changed");
    expect(diff.rows[0]![1]!.before).toBe(" 100 ");
    expect(diff.rows[0]![1]!.after).toBe("100");
    expect(diff.rows[1]![2]!.status).toBe("changed");
    expect(diff.rows[2]![0]!.status).toBe("changed");
    expect(diff.rows[2]![0]!.before).toBe("Carol");
    expect(diff.rows[2]![0]!.after).toBe("Dave");
  });

  it("marks added rows added and removed rows removed", () => {
    const short = parseTableFile("name,amount\nAlice,100\n", ",");
    const added = diffCsvTables(short, AFTER);
    expect(added.addedRows).toBe(2);
    expect(added.rows[1]![0]!.status).toBe("added");
    const removed = diffCsvTables(AFTER, short);
    expect(removed.removedRows).toBe(2);
    expect(removed.rows[1]![0]!.status).toBe("removed");
  });

  it("marks a renamed header changed", () => {
    const renamed = parseTableFile("name,total,note\nAlice,100,hello\n", ",");
    const diff = diffCsvTables(BEFORE, renamed);
    expect(diff.changedHeaders).toBe(1);
    expect(diff.headers[1]!.before).toBe("amount");
    expect(diff.headers[1]!.after).toBe("total");
  });

  it("finds no changes in identical tables", () => {
    const diff = diffCsvTables(BEFORE, BEFORE);
    expect(diff.changedCells).toBe(0);
    expect(diff.addedRows).toBe(0);
    expect(diff.removedRows).toBe(0);
  });
});

describe("buildCsvTable", () => {
  it("accepting everything gives the cleaned table", () => {
    const diff = diffCsvTables(BEFORE, AFTER);
    expect(buildCsvTable(BEFORE, AFTER, diff, acceptAllCsvDiff(diff))).toEqual(AFTER);
  });

  it("undoing everything gives the original table", () => {
    const diff = diffCsvTables(BEFORE, AFTER);
    expect(buildCsvTable(BEFORE, AFTER, diff, undoAllCsvDiff())).toEqual(BEFORE);
  });

  it("undoes one cell while keeping the rest", () => {
    const diff = diffCsvTables(BEFORE, AFTER);
    const decisions = acceptAllCsvDiff(diff);
    const kept = new Set(decisions.acceptedCells);
    kept.delete("0:1");
    const table = buildCsvTable(BEFORE, AFTER, diff, { ...decisions, acceptedCells: kept });
    expect(table.rows[0]![1]).toBe(" 100 ");
    expect(table.rows[0]![2]).toBe("hello");
  });

  it("undoing an added row drops it and undoing a removed row keeps it", () => {
    const short = parseTableFile("name,amount\nAlice,100\n", ",");
    const added = diffCsvTables(short, AFTER);
    const dropped = buildCsvTable(short, AFTER, added, undoAllCsvDiff());
    expect(dropped).toEqual(short);
    const kept = buildCsvTable(short, AFTER, added, acceptAllCsvDiff(added));
    expect(kept).toEqual(AFTER);
    const removed = diffCsvTables(AFTER, short);
    expect(buildCsvTable(AFTER, short, removed, undoAllCsvDiff())).toEqual(AFTER);
    expect(buildCsvTable(AFTER, short, removed, acceptAllCsvDiff(removed))).toEqual(short);
  });
});
