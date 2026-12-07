import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  JOURNAL_DIR,
  journalFile,
  unifiedDiff,
  type MemoryJournalEntry,
} from "./memory-journal.ts";
import { hashMemoryText } from "./memory-store.ts";
import {
  JOURNAL_ARCHIVE_DIR,
  applyUnifiedDiff,
  consolidateJournalRows,
  consolidateMemoryJournal,
  dedupeJournalRows,
  mergeJournalChains,
  parseJournalRows,
  renderJournalRows,
  restoreMemoryJournal,
  type JournalRow,
} from "./memory-consolidation.ts";

const BOT = "consolidation-fixture-bot";
let seq = 0;

function edit(path: string, before: string | null, after: string | null, extra: Partial<MemoryJournalEntry> = {}): MemoryJournalEntry {
  const diff = unifiedDiff(before ?? "", after ?? "", path);
  return {
    id: randomUUID(),
    at: 1_700_000_000_000 + seq++ * 1000,
    botId: BOT,
    path,
    actor: "upkeep",
    via: "tidy",
    kind: before === null ? "created" : after === null ? "deleted" : "edited",
    beforeHash: before === null ? null : hashMemoryText(before),
    afterHash: after === null ? null : hashMemoryText(after),
    before,
    diff: diff.text,
    added: diff.added,
    removed: diff.removed,
    canRevert: true,
    ...extra,
  };
}

const dup = (entry: MemoryJournalEntry): MemoryJournalEntry => ({ ...entry, id: randomUUID(), at: entry.at + 500 });

const line = (date: string, fact: string): string => `- ${date} · from capture · ${fact}\n`;

/** 25 rows: 10 distinct facts, 6 exact duplicates, 2 three-entry chains, 3 near-duplicates that must not merge. */
function fixture(): { rows: JournalRow[]; probes: string[]; allIds: string[] } {
  const facts = [
    "CTC is 3.6 LPA",
    "Lives in Bangalore",
    "Prefers Tamil replies",
    "Works on Data Engineer roles",
    "Allergic to peanuts",
    "Uses Copilot as default engine",
    "Swache Technologies, Nov 2025 to Aug 2026",
    "B.Tech ECE 2024",
    "Notice period is immediate",
    "Drives a scooter to work",
  ];
  const distinctTexts = facts.map((fact, i) => line(`2026-12-0${(i % 9) + 1}`, fact));
  const distinct = distinctTexts.map((text, i) => edit(`topics/d${i + 1}.md`, null, text));
  const m0 = line("2026-12-01", "CTC is 3.6 LPA");
  const m1 = m0 + line("2026-12-02", "Prefers morning standups");
  const m2 = m1 + line("2026-12-03", "Works from Bangalore");
  const m3 = m2 + line("2026-12-04", "Speaks Tamil and English");
  const chainA = [edit("MEMORY.md", m0, m1), edit("MEMORY.md", m1, m2), edit("MEMORY.md", m2, m3)];
  const c0 = line("2026-12-01", "CTC expected is 6 LPA");
  const c1 = c0 + line("2026-12-02", "Interview on 10 December");
  const c2 = c1 + line("2026-12-03", "Polopan replied");
  const chainB = [edit("topics/ctc.md", c0, c1), edit("topics/ctc.md", c1, c2), edit("topics/ctc.md", c2, c2 + line("2026-12-04", "Offer still pending"))];
  const nearVia = edit("topics/d1.md", distinctTexts[0]!, `${distinctTexts[0]!}${line("2026-12-05", "Never DM Tejasree on LinkedIn")}`, { via: "capture" });
  const nearPath = edit("MEMORY.md", m0, m0 + line("2026-12-05", "Likes filter coffee"));
  const nearCopy = edit("topics/other.md", null, line("2026-12-04", facts[3]!));
  const rows: JournalRow[] = [
    { entry: distinct[0]! }, { entry: nearVia }, { entry: distinct[1]! }, { entry: distinct[2]! },
    { entry: distinct[3]! }, { entry: distinct[4]! }, { entry: dup(distinct[0]!) }, { entry: dup(distinct[1]!) },
    ...chainA.map((entry) => ({ entry })), ...chainB.map((entry) => ({ entry })),
    { entry: distinct[5]! }, { entry: distinct[6]! }, { entry: distinct[7]! }, { entry: distinct[8]! }, { entry: distinct[9]! },
    { entry: dup(distinct[0]!) }, { entry: dup(distinct[1]!) }, { entry: dup(distinct[2]!) }, { entry: dup(distinct[2]!) },
    { entry: nearPath }, { entry: nearCopy },
  ];
  const probes = [
    ...facts,
    "Prefers morning standups", "Works from Bangalore", "Speaks Tamil and English",
    "Interview on 10 December", "Polopan replied", "Offer still pending",
    "Likes filter coffee", "Never DM Tejasree on LinkedIn",
  ];
  return { rows, probes, allIds: rows.map((row) => (row as { entry: MemoryJournalEntry }).entry.id) };
}

describe("applyUnifiedDiff", () => {
  it("round-trips unifiedDiff output", () => {
    const cases: Array<[string, string]> = [
      ["", "a\nb"],
      ["a\nb\nc\n", "a\nx\nc\nd\n"],
      ["a\nb\n", ""],
      ["one\ntwo\nthree\n", "zero\none\ntwo\nthree\n"],
    ];
    for (const [before, after] of cases) {
      expect(applyUnifiedDiff(before, unifiedDiff(before, after, "MEMORY.md").text)).toBe(after);
    }
    // The diff is line-based: a trailing newline on a text created from empty is not encoded.
    expect(applyUnifiedDiff("", unifiedDiff("", "a\nb\n", "MEMORY.md").text)).toBe("a\nb");
  });

  it("refuses a truncated diff", () => {
    const before = Array.from({ length: 60 }, (_, i) => `line ${i}`).join("\n");
    const after = Array.from({ length: 60 }, (_, i) => `changed ${i}`).join("\n");
    const diff = unifiedDiff(before, after, "p", 10);
    expect(diff.truncated).toBe(true);
    expect(applyUnifiedDiff(before, diff.text)).toBeNull();
  });
});

describe("dedupeJournalRows", () => {
  it("keeps the earliest copy and records the absorbed ids", () => {
    const first = edit("MEMORY.md", null, line("2026-12-01", "CTC is 3.6 LPA"));
    const second = dup(first);
    const { rows, duplicatesRemoved, absorbedIds } = dedupeJournalRows([{ entry: first }, { entry: second }]);
    expect(duplicatesRemoved).toBe(1);
    expect(absorbedIds).toEqual([second.id]);
    expect(rows).toHaveLength(1);
    const survivor = (rows[0] as { entry: MemoryJournalEntry }).entry;
    expect(survivor.id).toBe(first.id);
    expect(survivor.absorbedIds).toEqual([second.id]);
  });

  it("does not merge the same text on a different path", () => {
    const a = edit("MEMORY.md", null, line("2026-12-01", "CTC is 3.6 LPA"));
    const b = edit("topics/other.md", null, line("2026-12-01", "CTC is 3.6 LPA"));
    expect(dedupeJournalRows([{ entry: a }, { entry: b }]).duplicatesRemoved).toBe(0);
  });
});

describe("mergeJournalChains", () => {
  it("collapses a hash-linked chain into one entry spanning first before to last after", () => {
    const v0 = line("2026-12-01", "CTC is 3.6 LPA");
    const v1 = v0 + line("2026-12-02", "Prefers morning standups");
    const v2 = v1 + line("2026-12-03", "Works from Bangalore");
    const rows: JournalRow[] = [{ entry: edit("MEMORY.md", v0, v1) }, { entry: edit("MEMORY.md", v1, v2) }];
    const { rows: out, chainsMerged, entriesRemovedByChains } = mergeJournalChains(rows);
    expect(chainsMerged).toBe(1);
    expect(entriesRemovedByChains).toBe(1);
    expect(out).toHaveLength(1);
    const merged = (out[0] as { entry: MemoryJournalEntry }).entry;
    expect(merged.before).toBe(v0);
    expect(applyUnifiedDiff(merged.before ?? "", merged.diff)).toBe(v2);
    expect(hashMemoryText(v2)).toBe(merged.afterHash);
    expect(merged.absorbedIds).toHaveLength(1);
  });

  it("leaves a chain alone when a row cannot be reverted", () => {
    const v0 = line("2026-12-01", "CTC is 3.6 LPA");
    const v1 = v0 + line("2026-12-02", "Prefers morning standups");
    const v2 = v1 + line("2026-12-03", "Works from Bangalore");
    const rows: JournalRow[] = [
      { entry: edit("MEMORY.md", v0, v1) },
      { entry: edit("MEMORY.md", v1, v2, { canRevert: false }) },
    ];
    expect(mergeJournalChains(rows).rows).toHaveLength(2);
  });

  it("leaves a chain alone when the actor or via changes, and when a raw row intervenes", () => {
    const v0 = line("2026-12-01", "CTC is 3.6 LPA");
    const v1 = v0 + line("2026-12-02", "Prefers morning standups");
    const v2 = v1 + line("2026-12-03", "Works from Bangalore");
    const byActor: JournalRow[] = [{ entry: edit("MEMORY.md", v0, v1) }, { entry: edit("MEMORY.md", v1, v2, { actor: "person" }) }];
    expect(mergeJournalChains(byActor).rows).toHaveLength(2);
    const byRaw: JournalRow[] = [{ entry: edit("MEMORY.md", v0, v1) }, { raw: "not json" }, { entry: edit("MEMORY.md", v1, v2) }];
    const merged = mergeJournalChains(byRaw);
    expect(merged.rows).toHaveLength(3);
    expect((merged.rows[1] as { raw: string }).raw).toBe("not json");
  });

  it("is idempotent", () => {
    const { rows } = fixture();
    const once = consolidateJournalRows(rows).rows;
    expect(consolidateJournalRows(once).rows).toEqual(once);
  });
});

describe("measurement: seeded fixture", () => {
  it("keeps 100% fact recall and cuts the store by at least 20%", () => {
    const { rows, probes, allIds } = fixture();
    expect(rows).toHaveLength(25);
    const beforeText = renderJournalRows(rows);
    const beforeBytes = Buffer.byteLength(beforeText, "utf8");
    const { rows: after, report } = consolidateJournalRows(rows);
    const afterText = renderJournalRows(after);
    const afterBytes = Buffer.byteLength(afterText, "utf8");
    const surviving = after.filter((row): row is { entry: MemoryJournalEntry } => "entry" in row);
    const survivingIds = new Set(surviving.map((row) => row.entry.id));
    const absorbed = new Set(surviving.flatMap((row) => row.entry.absorbedIds ?? []));
    const missing = probes.filter((probe) => !afterText.includes(probe));
    const unaccounted = allIds.filter((id) => !survivingIds.has(id) && !absorbed.has(id));
    for (const entry of surviving.map((row) => row.entry)) {
      const rebuilt = applyUnifiedDiff(entry.before ?? "", entry.diff);
      expect(rebuilt).not.toBeNull();
      if (entry.kind === "deleted") expect(rebuilt).toBe("");
      // The diff is line-based, so a trailing newline on a text created from empty is not encoded.
      else expect([hashMemoryText(rebuilt!), hashMemoryText(`${rebuilt!}\n`)]).toContain(entry.afterHash);
    }
    const entryReduction = (report.beforeEntries - report.afterEntries) / report.beforeEntries;
    const byteReduction = (beforeBytes - afterBytes) / beforeBytes;
    console.info(`consolidation fixture: entries ${report.beforeEntries} -> ${report.afterEntries} (${(entryReduction * 100).toFixed(1)}% fewer), `
      + `bytes ${beforeBytes} -> ${afterBytes} (${(byteReduction * 100).toFixed(1)}% fewer), `
      + `duplicates ${report.duplicatesRemoved}, chains ${report.chainsMerged} (-${report.entriesRemovedByChains}), `
      + `recall ${probes.length - missing.length}/${probes.length}`);
    expect(missing).toEqual([]);
    expect(unaccounted).toEqual([]);
    expect(report.afterEntries).toBe(15);
    expect(report.duplicatesRemoved).toBe(6);
    expect(report.chainsMerged).toBe(2);
    expect(entryReduction).toBeGreaterThanOrEqual(0.2);
    expect(byteReduction).toBeGreaterThanOrEqual(0.2);
  });
});

describe("consolidateMemoryJournal on disk", () => {
  let counter = 0;
  const botIds: string[] = [];

  afterEach(() => {
    for (const botId of botIds.splice(0)) {
      rmSync(journalFile(botId), { force: true });
      try {
        for (const name of readdirSync(JOURNAL_ARCHIVE_DIR)) {
          if (name.startsWith(`${botId}.`)) rmSync(join(JOURNAL_ARCHIVE_DIR, name), { force: true });
        }
      } catch {
        // No archive directory yet when nothing was consolidated.
      }
    }
  });

  it("archives the original, writes the compacted file, and restores byte-identically", () => {
    const botId = `consolidation-disk-${process.pid}-${counter++}`;
    botIds.push(botId);
    const { rows } = fixture();
    const fixtureRows = rows.map((row) => {
      const entry = (row as { entry: MemoryJournalEntry }).entry;
      return { entry: { ...entry, botId } };
    });
    const original = renderJournalRows(fixtureRows);
    mkdirSync(JOURNAL_DIR, { recursive: true, mode: 0o700 });
    writeFileSync(journalFile(botId), original, { mode: 0o600 });
    const report = consolidateMemoryJournal(botId, new Date("2026-12-07T06:30:00.000Z"));
    expect(report.unchanged).toBe(false);
    expect(report.beforeEntries).toBe(25);
    expect(report.afterEntries).toBe(15);
    expect(report.archivePath).not.toBeNull();
    expect(readFileSync(report.archivePath!, "utf8")).toBe(original);
    expect(readFileSync(journalFile(botId), "utf8")).not.toBe(original);
    expect(parseJournalRows(readFileSync(journalFile(botId), "utf8"))).toHaveLength(15);
    const archivesBefore = readdirSync(JOURNAL_ARCHIVE_DIR).filter((name) => name.startsWith(`${botId}.`));
    expect(consolidateMemoryJournal(botId).unchanged).toBe(true);
    expect(readdirSync(JOURNAL_ARCHIVE_DIR).filter((name) => name.startsWith(`${botId}.`))).toEqual(archivesBefore);
    const restored = restoreMemoryJournal(botId, report.archivePath!);
    expect(restored).toEqual({ ok: true, entries: 25 });
    expect(readFileSync(journalFile(botId), "utf8")).toBe(original);
  });

  it("refuses an archive outside the archive directory and one belonging to another bot", () => {
    const botId = `consolidation-disk-${process.pid}-${counter++}`;
    botIds.push(botId);
    expect(restoreMemoryJournal(botId, join(JOURNAL_DIR, "..", "escape.ndjson")).ok).toBe(false);
    expect(restoreMemoryJournal(botId, "/tmp/elsewhere.ndjson").ok).toBe(false);
    const foreign = edit("MEMORY.md", null, line("2026-12-01", "CTC is 3.6 LPA"));
    mkdirSync(JOURNAL_ARCHIVE_DIR, { recursive: true, mode: 0o700 });
    const foreignPath = join(JOURNAL_ARCHIVE_DIR, `${botId}.foreign.ndjson`);
    writeFileSync(foreignPath, `${JSON.stringify(foreign)}\n`, { mode: 0o600 });
    try {
      expect(restoreMemoryJournal(botId, foreignPath)).toEqual({ ok: false, error: "archive belongs to another bot" });
    } finally {
      rmSync(foreignPath, { force: true });
    }
  });

  it("reports unchanged for a missing journal", () => {
    const botId = `consolidation-disk-${process.pid}-${counter++}`;
    botIds.push(botId);
    expect(consolidateMemoryJournal(botId)).toMatchObject({ unchanged: true, beforeEntries: 0, archivePath: null });
  });
});
