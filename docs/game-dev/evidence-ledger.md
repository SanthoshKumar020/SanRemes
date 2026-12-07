# Evidence ledger

Source: adapted from the claude-code-game-kit `docs/EVIDENCE.md`
(https://github.com/affaan-m/claude-code-game-kit, MIT). The kit's
ledger is a long table of video and documentation sources; this
ledger keeps the same grading discipline in SanRemes's own form.

## What it is

The evidence ledger is where a game-dev rule's source lives, and how
much to trust it. A claim from outside the project — a video, a doc,
a measurement, a number — gets a row here with a grade. Standard
engineering practice is not cited; only sourced claims are.

A sourced claim becomes a rule only at grade A or B. Grades C and D
stay labeled as tips, never as rules. A claim that turns out to be
wrong is not deleted: it is re-graded X, so nobody re-learns it the
expensive way.

## Grading scale

| Grade | Meaning |
|---|---|
| **A** | Official documentation read, or tested on this machine |
| **B** | Two or more independent sources report the same thing |
| **C** | One source, plausible, results shown |
| **D** | One source, vague or numbers unclear, description only, or a claim about the source's own product or sponsor |
| **X** | Contradicted or unusable |

Two reports from the same creator count as one source for grading.
A sponsor or affiliate link does not sink a whole source, but any
claim about the sponsor's own product is capped at D. A vendor's own
docs are A for what the product is and does (features, limits,
prices, terms, as stated on the day read); how good its results are
is graded apart, capped at D until an independent source (B) or this
machine's own test (A) shows it.

## Ledger format

One row per source. Keep the table in this file; add a row whenever
a new source changes a rule.

| ID | Source | Author | Date | What we have | Grade | Sponsor / promo |
|---|---|---|---|---|---|---|
| E01 | Title or URL | Who made it | When | Transcript, page read, test run — what was actually seen | A–X | None, or what the plug was |

IDs are sequential (`E01`, `E02`, …) and never reused. SOPs and
skills cite sources as `E##` wherever a claim comes from outside.
A row records what was actually seen — "description only" and
"search hit, not read" are honest entries, not gaps to hide.

## Rules for the game-dev skills

- Every game-dev skill records its sourced claims here, with a
  grade, before the claim is used as a rule.
- A skill never states a sourced claim as fact without its grade.
- When a source is a video, the ledger notes whether the transcript
  was read or only the description; a description-only source is D
  at best.
- When a claim is about an engine, the ledger notes the exact
  engine version the claim was checked against. Version matters:
  a claim for another version is unverified until re-checked.
- License claims are graded like any other claim, and the asset's
  own license page is the primary source. See
  `asset-licenses.md`.
