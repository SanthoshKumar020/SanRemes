---
name: game-perf-pass
description: "Investigate and fix performance problems (low FPS, hitches, memory growth, slow loads): measure first, fix the top offender, remeasure, and guard the budget with a smoke-test frame-time check."
---

# Performance Pass

Hit frame-time and memory budgets with evidence, not hunches. Measure
first, fix the top offender, remeasure. Then stop — no speculative
optimization.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its performance workflow and testing discipline are followed
here; the kit's dev script is described only as the project's own
check/test/smoke commands, and its engine-specific profiler pointers are
summarised generically.

## When to use this skill

- The person mentions lag, stutter, frame drops, or high memory.
- A build misses its frame budget on the target hardware.

## The workflow

1. Confirm the budget in `docs/ARCHITECTURE.md` (target FPS, min spec).
   Missing? Ask, then record it. 60 FPS means 16.6 ms per frame total.
2. Get a **baseline**: which scene or level, build type, hardware,
   numbers (average and worst frame time). Ask the person to run the
   profiler if it needs the editor UI. Tell them exactly which panel and
   which numbers to capture.
3. Identify the single biggest contributor. Do not guess. If the data is
   not available, add instrumentation (frame-time log, counters) first.
4. Propose one fix and the expected effect. Make that one change.
5. Remeasure with the same scene and hardware. Record before and after.
6. Repeat until the budget is met. Then stop.
7. **Add a guard.** The smoke test prints the run's frame times (mean,
   p95, p99, worst) on every engine that measures them; put a number in
   the `Smoke frame time` row of `docs/ARCHITECTURE.md` and smoke fails
   when the p95 goes over it. Read the mode it prints: headless (nothing
   drawn) and software-drawn runs are not GPU budgets. A stress scene the
   smoke loads makes the guard bite.
8. Record the result in the `docs/ARCHITECTURE.md` Budgets table
   ("Measured on" and "Last measured"), in the commit message when a
   commit is requested, and, if it was a trap, in
   `docs/TROUBLESHOOTING.md`.

## Common culprits

Per-frame allocations, too many draw calls, overdraw, unbounded entity
counts, physics on everything, expensive per-frame searches, loading on
the main thread, unpooled spawn/despawn, huge textures, log spam.

## Testing discipline that backs this up

- Static checks (`check`): seconds, after every edit. Unit tests (`test`):
  pure logic, no engine, no rendering, fast and deterministic. Headless
  smoke (`smoke`): boot the game for N frames, fail on errors in the log.
- Tests are deterministic: seed the RNG, inject time instead of reading
  the clock. Flaky tests get fixed or deleted, never ignored.
- Visual self-checks use several viewpoints: front, side, rear, top, a
  close-up of anything that moves, and the first, middle and last frame of
  any sequence. One-angle checks miss broken things.
- A change is not done until `check` and `test` pass.

## Rules

- Warn when measurements come from an editor or debug build. Those are not
  release truth. Measure on the production build at every milestone, not
  only when the game feels slow: small per-feature costs pile up quietly.
- One quality slider can halve the frame rate. Expose such settings in a
  debug panel, measure each, and ship sensible defaults plus graphics
  options.
- Never trade readability for micro-gains in non-hot code.
