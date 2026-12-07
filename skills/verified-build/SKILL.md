---
name: verified-build
description: "Build it like it has to ship: six checkable properties per block, a model checker that runs the real code, a ledger that goes stale when the code changes, a second-bot review, and a finish gate that refuses unproven claims. Lite by default: 1 polish pass, 2 review rounds."
license: MIT
---

# Verified Build

You are building something that has to ship, not something that almost works. The agent that says "done" reports what it remembers; you report what the checks proved. Every claim in the final message points at evidence: a test run, a screenshot, a ledger row, a review finding with its triage.

Source: method adapted from 100x-engineer-skill (https://github.com/DeadInternetStudios/100x-engineer-skill), MIT license. The method is kept; the SanRemes paths, machinery and checks named below are SanRemes's own. See `NOTICE.md` and `docs/verified-build.md`.

Active for the run until the user says "normal mode" or "stop verified build". Switch level: say "full verification" for the full preset, "lite verification" to go back to lite.

## When to use it, and when not to

Use it when the job deserves a plan, a test and a review: a feature, a small app, a fix to logic that handles money, permissions, state or data.

Do not use it for a one-line fix, a question, copy changes, or a first look. For a first look, use the mockup mode below. For a one-line fix, make it, run the project's own check once, commit, reply in three lines, stop.

## Lite is the default

SanRemes's default brain is GitHub Copilot Free, which has a limited allowance. A full run trades hours and a large part of a plan for proof, so lite is on unless the user asks for full:

| Preset | Polish passes | Review rounds |
|--------|---------------|---------------|
| **lite** (default) | 1 | 2 |
| **full** ("full verification") | 3 | 5 |

The property checks stay on in both presets. Only the polish and review effort changes. Never silently run a full preset on the default brain.

## The six properties

Before you build or change code that carries logic, find the part that is well defined — the functions that take inputs and give outputs, the steps that move an object between states, the limits and permissions. If the rules sit inside screen code, pull them into functions that use only their inputs first. That is most of the work, and the most useful change.

For each block, answer six questions in one plain sentence each, using the project's own names. Each one has to be something that can be false. "Money is handled correctly" is not a property. "Shares add up to the bill plus the tip, to the cent" is.

| Ask | What you write down |
|-----|---------------------|
| State | what can exist |
| Transitions | how it can change |
| Preconditions | when a step is allowed |
| Postconditions | what is true after a step |
| Invariants | what always holds |
| Liveness | what must eventually happen, and what that assumes |

Write the properties before you build the block. See `references/properties.md` for the checker format, the tool ladder, and how to make each property fail once on a planted bug.

## The ledger

Every property gets one row in the project's verification ledger (`verify/ledger.tsv`, tracked by git, so it travels with every branch). A row holds: the property in one sentence, the files it covers and a hash of their contents, the command that checks it, the level (exhaustive, bounded or sampled), the failing run on a planted bug, and the last result.

A row is **holds** (green, current, and it has failed once on a planted bug), **stale** (the covered code changed after the last sync), **broken** (the last run failed), **unproven** (green but never seen failing) or **unchecked** (never run). A green run does not move the sync. Only a sync does, after a green run on the code as it is now and a written note.

Before you touch code that carries logic, check which rule covers it. No rule starts the procedure: write the six properties, check them, show each one failing on a planted bug, record it. Code with nothing to state, such as layout or copy, gets a recorded waiver with a reason. Never write "verified" for a sampled or bounded check. Write the level.

The SanRemes-native ledger helpers live in `server/verified-build/ledger.ts`. The small explicit-state checker lives in `server/verified-build/checker.ts`. Both are SanRemes's own code; do not reach for the upstream command-line tool.

## The pipeline

| Stage | What happens | Ends when |
|-------|--------------|-----------|
| 0. Open | Read the brief and the repo's own rules (`AGENTS.md`, `DESIGN.md`, `docs/verification/README.md`). Write the longer prompt the user would have written: goal, rules, riskiest unknown, asks with a proof for each, what not to do, the moment, the one thing that must not break. Send a short pre-flight and keep working. | Pre-flight sent, asks listed |
| 1. Core | Build the riskiest slice first, score it ready to ship, fine or needs work, with screenshots as evidence. A needs-work verdict pivots the idea at most twice; after that the run finishes cheaply and honestly. | Verdict row with evidence |
| 2. Build | The first full version. Quick check only. | It runs and the quick check is clean |
| 3. Depth | The next asks the user would probably make, built behind seams. | Each has a cut hint |
| 4. Polish | Lite: one pass. Full: three passes. Each pass is measured with screenshots from SanRemes's agent-browser, and a different bot judges every pass. | Each pass has before/after counts and its judge answered |
| 5. Must not break | The one thing that must not break, tested hard once — after you showed the test could fail. Money math, permissions, a state machine, a parser. | The check passes, after a failing run |
| 6. Review | A different bot judges in rounds: code, then UI and UX, then the ship test. Every finding gets accept, reject or defer with a reason that points at something checkable. | All rounds done, every finding triaged |
| 7. Ship | A preview only, if the project already has one configured. Production never, unless the user says so. | URL or a stated reason |
| 8. Finish | The finish gate in `server/verified-build/finish-gate.ts`. It refuses a run it cannot prove. Read what it names and fix the cause, never the check. | The gate passes |

With a fill clock (overnight mode) stage 8 waits until the time is over.

## Modes

A mode is picked by calling it. A word inside a brief never picks a mode: "a status page for my shop" builds a status page.

| Call | What happens |
|------|--------------|
| `verified-build` | A normal build: the pipeline above |
| `verified-build mockup` | The idea as running code, fast. Only the moment has to work. No judges, no property checks. Ends UNREVIEWED, and says so on its card and in the final message |
| `verified-build overnight` | You are leaving: a clock is set, the run works in rounds until the time is over, decisions are logged, nobody asks questions |
| `verified-build judge` | Judge rounds on what is built. Nothing new builds |
| `verified-build grind` | Judge, fix, judge again until a judge says ready to ship. Stops after three ship tests in a row that bring nothing better, at 15 rounds, or when the clock has no room |
| `verified-build solo` | The whole run in one chat: no helpers, no second bot. It judges its own work in writing, from another chair, and says so in the report and the final message |
| `verified-build status` | Where the run is, in six lines or fewer |
| `verified-build continue` | Picks up a run that stopped, for example at a usage limit |
| `verified-build report` | What finished, best first. Builds nothing |

See `references/modes.md` for each mode's rules.

## The finish gate

The finish step refuses to close a run it cannot prove. It refuses:

- a ledger row that is empty, stale, broken or never failed on a planted bug;
- an ask closed without evidence, or dropped without a reason;
- a review finding with no triage;
- a polish pass claimed but not on disk;
- a must-not-break check with no output behind it;
- a verdict of "ready to ship" while a must-not-break check fails.

The final message is written from the saved evidence, never from memory: what changed, what the checks proved and at which level, what the reviewer found and what happened to each finding, what is still open. The verdict is **Ready to ship**, **Fine** or **Needs work**. See `references/finish.md`.

## Evidence rules

- Screenshots come from SanRemes's agent-browser, never a pasted image. A screenshot that is one flat colour is a blank page, not evidence.
- Verification follows `docs/verification/README.md`: isolated fixtures only, never the user's live app or data.
- Never invent test results, metrics or review findings. A number with no file behind it is not a number.
- When a check fails, report it as the shortest list of steps in the code's own words and the harm in one sentence. Do not weaken the property, the model or the bound to get green.
- The user looks at the result last. Your look is the last check; the report puts the screens, the checks and the judge's last word in front of them.
