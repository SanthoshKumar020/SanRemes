# Verified Build

Build it like it has to ship. Verified Build is a System and a skill for
work that deserves a plan, a test and a review: a feature, a small app,
a fix to logic that handles money, permissions, state or data. It is not
for one-line fixes, questions, copy changes or a first look.

## The method, in short

1. **Six properties per block.** Before building, write one plain
   sentence for each: state, transitions, preconditions,
   postconditions, invariants, liveness. Each one has to be something
   that can be false.
2. **Check them with a model that runs the real code.** The checker
   (`server/verified-build/checker.ts`) visits every reachable state
   of a small model, checks the invariants on each, runs the real
   functions on every allowed and every refused case, and prints the
   shortest steps to a failure.
3. **Keep a ledger.** `verify/ledger.tsv` holds one row per property:
   the sentence, the files it covers and a hash of their contents,
   the check command, the level, and the failing run on a planted
   bug. A row is holds, stale, broken, unproven or unchecked. A
   change to the covered code makes the row stale until it is
   re-checked and synced with a written note.
4. **A second bot reviews.** A different bot judges in rounds — code,
   then UI and UX, then the ship test. Every finding gets accept,
   reject or defer with a reason.
5. **The finish gate refuses unproven claims.** It will not close a
   run with a stale, broken or never-failed ledger row, an ask closed
   without evidence, a finding with no triage, or a must-not-break
   check with no output behind it.

The report is written from saved evidence (screenshots, test output,
decision log), never from the agent's memory. The verdict is **Ready
to ship**, **Fine** or **Needs work**.

## Lite by default

A full run trades hours and a large part of a model plan for proof.
SanRemes's default brain is GitHub Copilot Free, which has a limited
allowance, so lite is on unless you ask for full:

| Preset | Polish passes | Review rounds |
|--------|---------------|---------------|
| **lite** (default) | 1 | 2 |
| **full** ("full verification") | 3 | 5 |

The property checks stay on in both presets. Only the polish and
review effort changes.

## Modes

| Call | What happens |
|------|--------------|
| `verified-build` | A normal build: the pipeline above |
| `verified-build mockup` | The idea as running code, fast. Only the moment has to work. No judges, no property checks. Ends UNREVIEWED |
| `verified-build overnight` | You are leaving: a clock is set, the run works in rounds until the time is over, decisions are logged |
| `verified-build judge` | Judge rounds on what is built. Nothing new builds |
| `verified-build grind` | Judge, fix, judge again until a judge says ready to ship (capped at 15 rounds) |
| `verified-build solo` | The whole run in one chat: no helpers, no second bot. The report says nobody else looked |
| `verified-build status` / `continue` / `report` | Where the run is, pick up a stopped run, what finished |

## Worked example

The tip splitter in `server/verified-build/tip-splitter.ts` splits a
bill with a tip between people, in whole cents. Its six properties,
ledger row and planted-bug failure are in
`skills/verified-build/references/example-tip-splitter.md`. The
checker visits 75 states exhaustively; the planted bug (dropping the
leftover cents) fails in three steps:
`set-bill(100), set-people(3), compute`.

## What a pass means

- **exhaustive.** Every reachable state of the model was visited.
- **bounded.** The search stopped at a limit. No violation was found
  in what was visited. Liveness is never decided on a bounded search.
- **sampled.** Random or chosen cases. A pass proves nothing about
  the rest.

Never write "verified" for a sampled or bounded check. Write the
level, and say what the model leaves out (concurrency, the clock,
the network, the values not tried).

## Where it came from

The method is adapted from **100x-engineer-skill**
(<https://github.com/DeadInternetStudios/100x-engineer-skill>), by
DeadInternetStudios, MIT License (v0.1.4, beta). No upstream file is
included: the skill text is SanRemes's own, and the ledger, checker
and finish-gate helpers are SanRemes-native TypeScript. The upstream
command-line tool (and its Playwright screenshots) was not imported;
screenshots come from SanRemes's agent-browser and the judge is
another SanRemes bot. See `skills/verified-build/NOTICE.md` and
`THIRD_PARTY_NOTICES.md`.

Two honest notes: the upstream project is eight days old and in beta
at the time of this adaptation, and its claims about production
volume (1,000 pull requests a month, under 2% rollback) are the
author's own — they are not repeated here as fact.
