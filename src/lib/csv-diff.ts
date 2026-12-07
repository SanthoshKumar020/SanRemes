import type { TextTable } from "./table-data";

export type CsvCellStatus = "unchanged" | "changed" | "added" | "removed";

export interface CsvDiffCell {
  row: number;
  column: number;
  before: string;
  after: string;
  status: CsvCellStatus;
  /** `row:column`; header cells use row -1. */
  key: string;
}

export interface CsvDiff {
  headers: CsvDiffCell[];
  rows: CsvDiffCell[][];
  changedCells: number;
  changedHeaders: number;
  addedRows: number;
  removedRows: number;
}

export function csvCellKey(row: number, column: number): string {
  return `${row}:${column}`;
}

function diffCells(before: readonly string[], after: readonly string[], row: number, added: boolean, removed: boolean): CsvDiffCell[] {
  const columns = Math.max(before.length, after.length);
  return Array.from({ length: columns }, (_, column) => {
    const beforeCell = before[column] ?? "";
    const afterCell = after[column] ?? "";
    const status: CsvCellStatus = added ? "added" : removed ? "removed" : beforeCell === afterCell ? "unchanged" : "changed";
    return { row, column, before: beforeCell, after: afterCell, status, key: csvCellKey(row, column) };
  });
}

/** Every cell of a cleaning, before against after: changed cells, added rows and removed rows, aligned by
 * position. Row order is the tables' own order; a cleaning that reorders rows shows as cell changes. */
export function diffCsvTables(before: TextTable, after: TextTable): CsvDiff {
  const headers = diffCells(before.headers, after.headers, -1, false, false);
  const rows: CsvDiffCell[][] = [];
  const shared = Math.min(before.rows.length, after.rows.length);
  for (let row = 0; row < shared; row++) rows.push(diffCells(before.rows[row]!, after.rows[row]!, row, false, false));
  for (let row = shared; row < after.rows.length; row++) rows.push(diffCells([], after.rows[row]!, row, true, false));
  for (let row = shared; row < before.rows.length; row++) rows.push(diffCells(before.rows[row]!, [], row, false, true));
  return {
    headers,
    rows,
    changedCells: rows.flat().filter((cell) => cell.status === "changed").length,
    changedHeaders: headers.filter((cell) => cell.status === "changed").length,
    addedRows: Math.max(0, after.rows.length - before.rows.length),
    removedRows: Math.max(0, before.rows.length - after.rows.length),
  };
}

/** Which changes of a diff to keep: changed cells and headers by cell key, added rows and removed rows by row index. */
export interface CsvDiffDecisions {
  acceptedCells: ReadonlySet<string>;
  acceptedAddedRows: ReadonlySet<number>;
  acceptedRemovedRows: ReadonlySet<number>;
}

/** Keep everything the cleaning did. */
export function acceptAllCsvDiff(diff: CsvDiff): CsvDiffDecisions {
  return {
    acceptedCells: new Set([...diff.headers, ...diff.rows.flat()].filter((cell) => cell.status === "changed").map((cell) => cell.key)),
    acceptedAddedRows: new Set(diff.rows.filter((row) => row[0]?.status === "added").map((row) => row[0]!.row)),
    acceptedRemovedRows: new Set(diff.rows.filter((row) => row[0]?.status === "removed").map((row) => row[0]!.row)),
  };
}

/** Keep nothing the cleaning did: the table comes back exactly as it was. */
export function undoAllCsvDiff(): CsvDiffDecisions {
  return { acceptedCells: new Set(), acceptedAddedRows: new Set(), acceptedRemovedRows: new Set() };
}

/** The table a set of decisions leaves: accepted cells take the cleaned value, the rest keep the original;
 * an accepted added row stays, an accepted removed row goes. A column the cleaning added and the person
 * did not accept leaves no trailing empty cell behind. */
export function buildCsvTable(before: TextTable, after: TextTable, diff: CsvDiff, decisions: CsvDiffDecisions): TextTable {
  const trim = (values: string[], cells: readonly CsvDiffCell[], beforeRow: readonly string[], afterRow: readonly string[]): string[] => {
    const kept = [...values];
    while (kept.length > 0) {
      const column = kept.length - 1;
      const cell = cells[column]!;
      if (cell.status !== "changed") break;
      const keptSide = decisions.acceptedCells.has(cell.key) ? afterRow : beforeRow;
      if (column < keptSide.length) break;
      kept.pop();
    }
    return kept;
  };
  const headers = trim(diff.headers.map((cell) => (cell.status === "changed" && decisions.acceptedCells.has(cell.key) ? cell.after : cell.before)), diff.headers, before.headers, after.headers);
  const rows: string[][] = [];
  for (const row of diff.rows) {
    const index = row[0]!.row;
    const status = row[0]!.status;
    if (status === "added") {
      if (decisions.acceptedAddedRows.has(index)) rows.push(row.map((cell) => cell.after));
      continue;
    }
    if (status === "removed") {
      if (!decisions.acceptedRemovedRows.has(index)) rows.push(row.map((cell) => cell.before));
      continue;
    }
    rows.push(trim(row.map((cell) => (cell.status === "changed" && decisions.acceptedCells.has(cell.key) ? cell.after : cell.before)), row, before.rows[index]!, after.rows[index]!));
  }
  return { headers, rows };
}
