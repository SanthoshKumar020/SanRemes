// The verification ledger: one row per property, tracked by git, travelling
// with the branch. Each row holds a hash of the code it covers, so drift is
// found by the machine and not by anyone's memory. A green run does not move
// the sync. Only a sync does, after a green run on the code as it is now and
// a written note.
import { createHash } from "node:crypto";

export type LedgerStatus = "holds" | "stale" | "broken" | "unproven" | "unchecked";
export type LedgerLevel = "exhaustive" | "bounded" | "sampled";

export interface LedgerRow {
  id: string;
  kind: string;
  property: string;
  covers: string[];
  coversHash: string;
  command: string;
  level: LedgerLevel;
  red: string;
  status: LedgerStatus;
  checkedAt: string;
  commit: string;
}

export interface CoveredFile {
  path: string;
  content: string;
}

export function coversHash(files: CoveredFile[]): string {
  const hash = createHash("sha256");
  for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    hash.update(`${file.path}\n${file.content}\n`);
  }
  return hash.digest("hex");
}

export type LastRun = "pass" | "fail" | "never";

export function computeStatus(
  row: LedgerRow,
  files: CoveredFile[],
  lastRun: LastRun,
  redSeen: boolean,
): LedgerStatus {
  if (lastRun === "never") return "unchecked";
  if (lastRun === "fail") return "broken";
  if (row.coversHash !== coversHash(files)) return "stale";
  if (!redSeen) return "unproven";
  return "holds";
}

const HEADER = [
  "id",
  "kind",
  "property",
  "covers",
  "covers_hash",
  "command",
  "level",
  "red",
  "status",
  "checked_at",
  "commit",
].join("\t");

export function serializeLedgerTsv(rows: LedgerRow[]): string {
  const lines = [HEADER];
  for (const row of rows) {
    lines.push(
      [
        row.id,
        row.kind,
        row.property,
        row.covers.join(","),
        row.coversHash,
        row.command,
        row.level,
        row.red,
        row.status,
        row.checkedAt,
        row.commit,
      ].join("\t"),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function parseLedgerTsv(text: string): LedgerRow[] {
  const lines = text.split("\n").filter((line) => line.length > 0);
  if (lines.length === 0) return [];
  const rows: LedgerRow[] = [];
  for (const line of lines.slice(1)) {
    const parts = line.split("\t");
    if (parts.length !== 11) continue;
    const [id, kind, property, covers, coversHashValue, command, level, red, status, checkedAt, commit] = parts;
    rows.push({
      id,
      kind,
      property,
      covers: covers === "" ? [] : covers.split(","),
      coversHash: coversHashValue,
      command,
      level: level as LedgerLevel,
      red,
      status: status as LedgerStatus,
      checkedAt,
      commit,
    });
  }
  return rows;
}
