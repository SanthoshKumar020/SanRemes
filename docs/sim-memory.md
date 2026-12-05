# Self-Improvement Memory (SIM)

Memory for the harness optimizer, not the task policy. Adapted from
"Self-Improvement Memory Enables Continual Recursive Self-Improvement"
(Yu et al., arXiv:2611.18856v1): a structured ledger of what was tried, what
was predicted, and what actually happened, grouped by root-cause hypothesis.
The optimizer reads the whole ledger before proposing or selecting, so a
lesson learned in one release survives a version bump and a driver-model
switch instead of being re-learned or misattributed.

## The ledger

One JSON file per run: `{next_id, carried_from, aliases, problems[]}`.

- Each problem is `{id, name, opened_round, attempts[]}`. The name is the
  root-cause hypothesis in the proposer's own words.
- Each attempt is `{round, sample, accepted, backfilled, what, files,
  predicted, fixed, missed, passed, total, domain}`. `predicted` is written
  before evaluation; `fixed` and `missed` after. `passed/total` is the
  evolve-set score. `accepted` means the selector chose the candidate that
  round, even if some predicted fixes failed.
- `carried_from` names the source run, such as `v0.1.38/copilot`.
  `aliases` maps merged problem ids to the surviving id, such as `P6 -> P5`.

## The rules

1. Only the chosen candidate is recorded each round — including when it
   regresses or fails. Rejected candidates are never written.
2. The proposer and the selector both receive the complete memory. No
   retrieval, no truncation.
3. Each proposal cites an existing root cause by id, or names a new one.
4. Entries merge deterministically on identical root-cause text, preserving
   all attempts and recording the alias.
5. Entry matching is decided by the proposer; there is no similarity model.
6. The eight prompt rules in `SIM_RULES` (`prompts.ts`) govern how entries
   are weighed: check domain, benchmark and model behind each entry; start
   from an existing diagnosis when it explains the failure; reuse rationale
   and reassess after a benchmark or model change; revise on new evidence;
   revisit a tested direction only on new evidence; create a new entry when
   nothing explains the failure; weight task-specific evidence less when
   both benchmark and model change.

## Files

- `sim.ts` — schema, validation, JSON serialization, file load/save.
- `prompts.ts` — `renderSim` (complete memory, never truncated),
  `buildProposerPrompt`, `buildSelectorPrompt`, `SIM_RULES`.
- `record.ts` — `openAttempt` (record prediction before evaluation),
  `closeAttempt` (record outcome after), `mergeProblem` / `mergeSim`,
  `createSimHandle` (one mutable handle over a ledger for an optimizer loop).
- `markdown.ts` — the Markdown view of the ledger: `renderSimMarkdown`
  (deterministic; index with `#p1` anchors, aliases, one `## P<n>`
  section per problem, `### Attempt N` subsections, free text as JSON
  strings so any content round-trips exactly), `parseSimMarkdown`
  (strict; rejects malformed edits without touching the JSON),
  `searchSim` (case-insensitive substring match across names, attempts,
  files and tasks; a blank query returns every problem). The JSON ledger
  stays the machine-readable source of truth; the Markdown is the
  human-readable, editable view of it.

## The Markdown view

`gepa-evolve` renders and applies it:

- `gepa-evolve --sim sim.json --markdown-out sim.md` — write the
  Markdown view of a ledger. Also accepted after a full run
  (`--target … --proposals … --markdown-out sim.md`).
- `gepa-evolve --sim sim.json --markdown-in sim.md` — apply an edited
  Markdown file back to the JSON. The Markdown is parsed and validated
  first; a malformed edit is rejected and the JSON is left untouched.

## Using it later

`createSimHandle` is the consumption point for the evaluator-optimizer in
`server/agent-patterns/`: its `improve` step calls `openAttempt` with the
prediction before running the candidate, and its `evaluate` step calls
`closeAttempt` with the outcome after. Its proposer and selector prompts
embed `renderSim`. This module is foundation only and is not wired into any
live turn yet; wiring is v0.1.39 work.

## In SanRemes terms

- Harness: the build/verify pipeline (typecheck, lint, vitest, isolated
  fixtures, finish-gate in `server/ship/` and `server/verified-build/`).
- Policy model: the driver model (Copilot, Groq, Gemini, Claude).
- Benchmark change: a new feature, version or release.
- Policy-model change: switching driver.
