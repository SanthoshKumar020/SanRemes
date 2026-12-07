// Deterministic, model-free consolidation of the memory journal: the append-only
// NDJSON audit trail in memory-journal.ts grows a row per memory change, so repeated
// saves of the same change and chains of successive edits to one file accumulate rows
// that describe the same net change. This module compacts those rows offline, with the
// pre-consolidation file archived first and every absorbed row id recorded on its
// survivor, so the compaction is reversible from the archive.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

import { writeFileAtomic } from "./atomic.ts";
import { JOURNAL_DIR, journalFile, unifiedDiff, type MemoryJournalEntry } from "./memory-journal.ts";
import { hashMemoryText } from "./memory-store.ts";

export const JOURNAL_ARCHIVE_DIR = join(JOURNAL_DIR, "archive");

export interface JournalConsolidationReport {
  botId: string;
  beforeEntries: number;
  beforeBytes: number;
  afterEntries: number;
  afterBytes: number;
  duplicatesRemoved: number;
  chainsMerged: number;
  entriesRemovedByChains: number;
  absorbedIds: string[];
  archivePath: string | null;
  unchanged: boolean;
}

export type JournalRow = { entry: MemoryJournalEntry } | { raw: string };

function isJournalEntry(value: unknown): value is MemoryJournalEntry {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.at === "number" && typeof row.path === "string" && typeof row.kind === "string";
}

/** Rows in file order; a line that is not a journal entry is carried through verbatim and never merged. */
export function parseJournalRows(text: string): JournalRow[] {
  if (text === "") return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines.map((line) => {
    try {
      const value: unknown = JSON.parse(line);
      if (isJournalEntry(value)) return { entry: value };
    } catch {
      // A malformed line is opaque data, not a failed parse to drop.
    }
    return { raw: line };
  });
}

export function renderJournalRows(rows: readonly JournalRow[]): string {
  if (rows.length === 0) return "";
  return `${rows.map((row) => ("entry" in row ? JSON.stringify(row.entry) : row.raw)).join("\n")}\n`;
}

function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** Applies a diff in the exact format unifiedDiff writes; null when it does not apply cleanly. */
export function applyUnifiedDiff(before: string, diff: string): string | null {
  const lines = diff.split("\n");
  if (lines.length < 2 || !lines[0]?.startsWith("--- ") || !lines[1]?.startsWith("+++ ")) return null;
  const source = splitLines(before);
  const out: string[] = [];
  let cursor = 0;
  let index = 2;
  while (index < lines.length) {
    const header = lines[index]!;
    if (header.startsWith("…")) return null;
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(header);
    if (!hunk) return null;
    const oldStart = Number(hunk[1]);
    const oldCount = hunk[2] === undefined ? 1 : Number(hunk[2]);
    const start = oldCount === 0 ? oldStart : oldStart - 1;
    if (start < cursor || start > source.length) return null;
    out.push(...source.slice(cursor, start));
    cursor = start;
    index += 1;
    let consumed = 0;
    while (index < lines.length && (lines[index]!.startsWith(" ") || lines[index]!.startsWith("-") || lines[index]!.startsWith("+"))) {
      const op = lines[index]!;
      const text = op.slice(1);
      if (op.startsWith(" ")) {
        if (source[cursor] !== text) return null;
        out.push(text);
        cursor += 1;
        consumed += 1;
      } else if (op.startsWith("-")) {
        if (source[cursor] !== text) return null;
        cursor += 1;
        consumed += 1;
      } else {
        out.push(text);
      }
      index += 1;
    }
    if (consumed !== oldCount) return null;
  }
  out.push(...source.slice(cursor));
  const text = out.join("\n");
  // unifiedDiff splits on lines, so a trailing newline is not in the diff; the
  // rebuilt text keeps the source's trailing newline, and the hash check in the
  // caller rejects the merge when that does not match the recorded after state.
  return text === "" || !before.endsWith("\n") ? text : `${text}\n`;
}

function duplicateKey(entry: MemoryJournalEntry): string {
  return JSON.stringify([
    entry.botId, entry.path, entry.actor, entry.via, entry.threadId ?? null, entry.kind,
    entry.beforeHash, entry.afterHash, entry.before, entry.diff, entry.added, entry.removed,
    entry.canRevert, entry.revertUnavailableReason ?? null,
  ]);
}

function absorbedOf(entry: MemoryJournalEntry): string[] {
  return entry.absorbedIds ?? [];
}

/** Exact-duplicate rows collapse onto their first occurrence, which records the absorbed ids. */
export function dedupeJournalRows(rows: readonly JournalRow[]): { rows: JournalRow[]; duplicatesRemoved: number; absorbedIds: string[] } {
  const seen = new Map<string, MemoryJournalEntry>();
  const out: JournalRow[] = [];
  let duplicatesRemoved = 0;
  const absorbedIds: string[] = [];
  for (const row of rows) {
    if (!("entry" in row)) {
      out.push(row);
      continue;
    }
    const survivor = seen.get(duplicateKey(row.entry));
    if (!survivor) {
      seen.set(duplicateKey(row.entry), row.entry);
      out.push(row);
      continue;
    }
    const absorbed = [row.entry.id, ...absorbedOf(row.entry)];
    survivor.absorbedIds = [...absorbedOf(survivor), ...absorbed];
    absorbedIds.push(...absorbed);
    duplicatesRemoved += 1;
  }
  return { rows: out, duplicatesRemoved, absorbedIds };
}

function chainable(a: MemoryJournalEntry, b: MemoryJournalEntry): boolean {
  return a.path === b.path && a.actor === b.actor && a.via === b.via && a.threadId === b.threadId
    && a.afterHash !== null && b.beforeHash === a.afterHash;
}

function mergeChain(run: readonly MemoryJournalEntry[]): MemoryJournalEntry | null {
  const first = run[0]!;
  const last = run[run.length - 1]!;
  if (run.some((entry) => !entry.canRevert)) return null;
  if (first.before === null && first.kind !== "created") return null;
  if (first.kind === "created" && last.kind === "deleted") return null;
  const finalAfter = applyUnifiedDiff(last.before ?? "", last.diff);
  if (finalAfter === null) return null;
  if (last.kind === "deleted") {
    if (last.afterHash !== null || finalAfter !== "") return null;
  } else if (hashMemoryText(finalAfter) !== last.afterHash) {
    return null;
  }
  const mergedDiff = unifiedDiff(first.before ?? "", finalAfter, first.path);
  const absorbed = run.slice(1).flatMap((entry) => [entry.id, ...absorbedOf(entry)]);
  return {
    id: first.id,
    at: first.at,
    botId: first.botId,
    path: first.path,
    actor: first.actor,
    via: first.via,
    ...(first.threadId ? { threadId: first.threadId } : {}),
    kind: last.kind === "deleted" ? "deleted" : first.kind === "created" ? "created" : "edited",
    beforeHash: first.beforeHash,
    afterHash: last.afterHash,
    before: first.before,
    diff: mergedDiff.text,
    added: mergedDiff.added,
    removed: mergedDiff.removed,
    canRevert: true,
    ...([...absorbedOf(first), ...absorbed].length ? { absorbedIds: [...absorbedOf(first), ...absorbed] } : {}),
  };
}

/**
 * Consecutive edits to one file linked by hash (each entry's beforeHash is the previous
 * entry's afterHash) collapse into one entry spanning the first before to the last after.
 * Anything that does not link exactly — a different actor, via, thread, a gap, an
 * unrevertable row, a diff that does not apply — is left untouched.
 */
export function mergeJournalChains(rows: readonly JournalRow[]): { rows: JournalRow[]; chainsMerged: number; entriesRemovedByChains: number; absorbedIds: string[] } {
  const out: JournalRow[] = [];
  let chainsMerged = 0;
  let entriesRemovedByChains = 0;
  const absorbedIds: string[] = [];
  let index = 0;
  while (index < rows.length) {
    const row = rows[index]!;
    if (!("entry" in row)) {
      out.push(row);
      index += 1;
      continue;
    }
    let end = index + 1;
    while (end < rows.length && "entry" in rows[end]! && chainable((rows[end - 1] as { entry: MemoryJournalEntry }).entry, (rows[end] as { entry: MemoryJournalEntry }).entry)) end += 1;
    if (end - index < 2) {
      out.push(row);
      index += 1;
      continue;
    }
    let merged: MemoryJournalEntry | null = null;
    let mergedEnd = end;
    while (mergedEnd - index >= 2 && !merged) {
      merged = mergeChain(rows.slice(index, mergedEnd).map((r) => (r as { entry: MemoryJournalEntry }).entry));
      if (!merged) mergedEnd -= 1;
    }
    if (!merged) {
      out.push(row);
      index += 1;
      continue;
    }
    out.push({ entry: merged });
    const absorbed = merged.absorbedIds ?? [];
    absorbedIds.push(...absorbed);
    chainsMerged += 1;
    entriesRemovedByChains += mergedEnd - index - 1;
    index = mergedEnd;
  }
  return { rows: out, chainsMerged, entriesRemovedByChains, absorbedIds };
}

export function consolidateJournalRows(rows: readonly JournalRow[]): { rows: JournalRow[]; report: Omit<JournalConsolidationReport, "botId" | "beforeBytes" | "afterBytes" | "archivePath" | "unchanged"> } {
  const deduped = dedupeJournalRows(rows);
  const chained = mergeJournalChains(deduped.rows);
  return {
    rows: chained.rows,
    report: {
      beforeEntries: rows.filter((row) => "entry" in row).length,
      afterEntries: chained.rows.filter((row) => "entry" in row).length,
      duplicatesRemoved: deduped.duplicatesRemoved,
      chainsMerged: chained.chainsMerged,
      entriesRemovedByChains: chained.entriesRemovedByChains,
      absorbedIds: [...deduped.absorbedIds, ...chained.absorbedIds],
    },
  };
}

export function journalArchivePath(botId: string, at: Date = new Date()): string {
  const stamp = at.toISOString().replace(/[-:]/g, "").replace(/\..*$/, "");
  let path = join(JOURNAL_ARCHIVE_DIR, `${botId}.${stamp}.ndjson`);
  let suffix = 2;
  while (existsSync(path)) {
    path = join(JOURNAL_ARCHIVE_DIR, `${botId}.${stamp}-${suffix}.ndjson`);
    suffix += 1;
  }
  return path;
}

function unchangedReport(botId: string, beforeEntries: number, beforeBytes: number): JournalConsolidationReport {
  return {
    botId, beforeEntries, beforeBytes, afterEntries: beforeEntries, afterBytes: beforeBytes,
    duplicatesRemoved: 0, chainsMerged: 0, entriesRemovedByChains: 0, absorbedIds: [], archivePath: null, unchanged: true,
  };
}

/**
 * Compacts one bot's journal file on disk. The pre-consolidation file is archived
 * first; the consolidated file replaces it atomically. Call after flushMemoryJournal:
 * a queued append landing mid-run is lost, as with pruneMemoryJournal.
 */
export function consolidateMemoryJournal(botId: string, at: Date = new Date()): JournalConsolidationReport {
  let text: string;
  try {
    text = readFileSync(journalFile(botId), "utf8");
  } catch {
    return unchangedReport(botId, 0, 0);
  }
  const beforeBytes = Buffer.byteLength(text, "utf8");
  const rows = parseJournalRows(text);
  const { rows: consolidated, report } = consolidateJournalRows(rows);
  if (report.duplicatesRemoved === 0 && report.entriesRemovedByChains === 0) {
    return unchangedReport(botId, report.beforeEntries, beforeBytes);
  }
  const archivePath = journalArchivePath(botId, at);
  mkdirSync(JOURNAL_ARCHIVE_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(archivePath, text, { mode: 0o600 });
  const out = renderJournalRows(consolidated);
  writeFileAtomic(journalFile(botId), out, { mode: 0o600 });
  return {
    botId,
    beforeEntries: report.beforeEntries,
    beforeBytes,
    afterEntries: report.afterEntries,
    afterBytes: Buffer.byteLength(out, "utf8"),
    duplicatesRemoved: report.duplicatesRemoved,
    chainsMerged: report.chainsMerged,
    entriesRemovedByChains: report.entriesRemovedByChains,
    absorbedIds: report.absorbedIds,
    archivePath,
    unchanged: false,
  };
}

/** Restores a bot's journal from one of its own archives; the archive must live under the archive directory. */
export function restoreMemoryJournal(botId: string, archivePath: string): { ok: true; entries: number } | { ok: false; error: string } {
  const root = resolve(JOURNAL_ARCHIVE_DIR);
  const resolved = resolve(archivePath);
  if (resolved !== root && !resolved.startsWith(root + sep)) return { ok: false, error: "archive path is outside the journal archive" };
  let text: string;
  try {
    text = readFileSync(resolved, "utf8");
  } catch {
    return { ok: false, error: "no such archive" };
  }
  const rows = parseJournalRows(text);
  for (const row of rows) {
    if ("entry" in row && row.entry.botId !== botId) return { ok: false, error: "archive belongs to another bot" };
  }
  writeFileAtomic(journalFile(botId), text, { mode: 0o600 });
  return { ok: true, entries: rows.filter((row) => "entry" in row).length };
}
