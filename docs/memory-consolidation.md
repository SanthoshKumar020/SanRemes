# Memory journal consolidation

Sleep-time compaction for the memory journal, the append-only NDJSON audit trail
(`memory-journal.ts`: one row per memory change, under the data directory's
`memory-journal/<botId>.ndjson`). The journal is the JSONL memory store; the
Markdown notebook (`MEMORY.md`) already has its own upkeep — deterministic
exact-duplicate removal in `memory-tidy.ts` and model-judged contradiction
handling in `memory-dream.ts` — and this does not touch it.

## What it does

`server/memory-consolidation.ts`, deterministic and model-free, no network, no
background scheduler:

1. **Exact duplicates** — rows identical on path, kind, actor, via, thread,
   hashes, before text and diff collapse onto their first occurrence.
2. **Hash-linked chains** — consecutive edits to one file where each entry's
   `beforeHash` is the previous entry's `afterHash` collapse into one entry
   spanning the first `before` to the last `after`. The merged diff is rebuilt
   from those two states and its hash is verified against the last entry's
   `afterHash`; any mismatch leaves the chain untouched.
3. **Nothing else merges.** A different actor, via or thread, an unrevertable
   row, a malformed line, a gap between rows, or hashes that do not link all
   block a merge. Malformed lines pass through verbatim.

Every surviving entry records the ids it absorbed in `absorbedIds`, so no row
vanishes without a trace. The pre-consolidation file is archived first, under
`memory-journal/archive/<botId>.<timestamp>.ndjson`, and the compacted file
replaces the journal atomically.

## Manual trigger

No auto-run. `POST /api/bots/:id/memory/journal/consolidate` (same gate as the
tidy-up: memory upkeep must be switched on for the bot; the queued journal
appends are flushed first). It returns the report — entry and byte counts
before/after, duplicates removed, chains merged, absorbed ids, archive path —
plus the memory overview. Rollback is
`POST /api/bots/:id/memory/journal/restore` with `{ archivePath }`; the path
must live under the archive directory and the archive must belong to the bot.

## Measurement

`server/memory-consolidation.test.ts` seeds a 25-row fixture (10 distinct
facts, 6 exact duplicates, 2 three-entry chains, 3 near-duplicates that must
not merge) and asserts the result: 25 → 15 entries (40.0% fewer), 12,893 →
7,986 bytes (38.1% fewer), 18/18 probe facts survive, every original id is
either surviving or absorbed, and every surviving entry's diff rebuilds to its
recorded after-hash. The keep threshold is 100% recall and ≥20% size
reduction on that fixture. A second run on a consolidated file is a no-op.

## Limits

- The diff format is line-based, so a trailing newline on a text created from
  empty is not encoded; a merged entry whose chain starts at a creation still
  reverts correctly (reverting a creation deletes the file), but its `after`
  text rebuilds without the trailing newline.
- Consolidation rewrites the journal file, so it must run after the journal
  queue is flushed; the route does this, and direct callers must too.
- It compacts the audit trail, not the notebook: the notebook's own tidy-up
  still handles expired and contradicted facts.
