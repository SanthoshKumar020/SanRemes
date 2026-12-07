---
name: game-bug-hunt
description: "Diagnose and fix a bug, crash or weird behaviour systematically: reproduce first, one hypothesis and one change at a time, and lock the fix in with a regression test."
---

# Game Bug Hunt

Find root causes with minimal thrash. One change at a time, with evidence.
Fix the cause, not the symptom.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its bug workflow and testing pyramid are followed here; the
Claude Code commands it assumed are replaced with plain conversation, and
the kit's dev script is described only as the project's own
check/test/smoke commands.

## When to use this skill

- The person reports something broken, pastes an error, or says "it
  doesn't work".
- A crash, a soft lock, or behaviour that contradicts the design.

## The workflow

1. **Intake.** Get exact error text, steps, expected vs actual, frequency
   (always, sometimes, once), engine/build type. Ask for what is missing.
   Do not guess a fix yet.
2. **Reproduce.** Find a command, test, scene or seed that reproduces it.
   No repro? Propose logging to add, add it, collect. Cannot reproduce
   means do not guess a fix.
3. **Facts.** Recent commits and the diff since last known good. If the
   cause is unclear, propose a bisect. Shrink to the smallest scene, level
   or test that still fails.
4. **Hypotheses.** List up to 3, ranked, each with what evidence would
   confirm or refute it. Show the person.
5. **Test one hypothesis at a time.** Change exactly one thing, run the
   repro, record the outcome in a running list (hypothesis, change,
   result).
6. **Root cause.** State it in one or two sentences, including why the bug
   was possible — not just why it happened.
7. **Fix and lock in.** Smallest correct fix, plus a regression test when
   feasible. Run `check`, `test`, and `smoke` if relevant. A change is not
   done until `check` and `test` pass.
8. **Record.** If it cost 30+ minutes or is likely to recur, add a
   `docs/TROUBLESHOOTING.md` entry.

After 3 failed hypotheses, switch to the `game-stuck` skill.

## Severity and the release bar

Every bug gets a severity (how bad) and a priority (how soon). Severity
does not change with the schedule; priority does.

- **S1 Blocker:** the game cannot be finished, data is lost, or players
  are harmed — crash on start, save corruption, a soft lock on the main
  path.
- **S2 Major:** a main feature is broken, with a workaround — a boss that
  sometimes does not spawn, rebinding that does not save.
- **S3 Minor:** wrong but playable — a wrong sound, a clipped label, a
  sprite drawn behind a wall.
- **S4 Cosmetic:** polish — a pixel off, a slightly late animation.

Priority P1 to P3 says when: P1 now (this build), P2 before the next
release, P3 when there is time. Release candidate bar: no open S1; every
open S2 has a written workaround in the known issues and is planned for
the first patch; S3 and S4 are listed. A bug that reaches players at S1
gets a hotfix.

## Testing discipline

- Static/parse checks (`check`): seconds. Run after every edit.
- Unit tests (`test`): pure logic with no engine, no rendering. Fast and
  deterministic. Test state machines, scoring, inventory, damage math,
  procedural generation with a fixed seed, save/load round trips, input
  buffering, cooldown timers, pathfinding on small grids.
- Headless smoke test (`smoke`): boot the game for N frames with no window
  or a dummy driver. Fails on errors in the log.
- Scripted scenarios as the project matures: simulated input traces or
  replays, assert on end state.
- Manual playtests: for feel, fun, readability. Logged per the
  `game-playtest-report` skill.
- Tests run without the editor or a display wherever the engine allows.
  Tests are deterministic: seed the RNG, inject time instead of reading
  the clock. Name tests as behaviours, one assertion idea per test. Flaky
  tests get fixed or deleted, never ignored.
- When a tool or pipeline is built, build an exam alongside it: a fixed set
  of inputs with known-good expected outputs, numeric pass criteria, one
  command to run it all, a printed score. Add every new failure case to
  the exam.
- Before saying "done", run the interaction smoke checklist: walk into
  every wall and stand on roofs looking for holes in floors; spawn points
  clear of geometry and every room exitable; frame-rate floor measured on
  the target machine as a number; every key on the controls screen does
  what it says; every menu button leads somewhere; player model, hands and
  held item visible in first and third person; audio plays in a fresh run;
  enemies cannot see or hit through walls; every vehicle enterable, drivable
  and exitable; every time-of-day and weather preset readable; animation
  spot-checked from two angles.

## Evidence

Label any claim about engine behaviour **verified** or **unverified**.
Verify before relying on it. Grade sourced claims by how well they are
backed — see `docs/game-dev/evidence-ledger.md`.
