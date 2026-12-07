---
name: game-procgen
description: "Design, build, test or debug procedurally generated levels, maps, dungeons, nights or runs: invariants first, one seed in and the same level out, validate-reject-retry with a hand-made fallback, and property tests over hundreds of seeds."
---

# Procedural Generation

A new level every run that is **fair every time**, can be replayed from
one number, and is tested like any other system. Making levels is the easy
half. Proving that every one of them can be finished, and is fun to
finish, is the work.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its procedural-generation workflow is followed here; the kit's
worked example and engine notes are summarised, and its slash-command
trigger is replaced with plain conversation.

## When to use this skill

- The person asks for random or generated levels, replayable seeds, "why
  is this seed broken", or making a hand-made level into a generator.
- Not for generating art or audio assets — that is `game-gen-brief` and
  `game-asset-intake`.

## When to use it, and when not

- Use it when replay is the point (a run, a night, a dungeon floor) and
  the content follows rules you can write down.
- Prefer a hand-made level when the game is short, when one level carries
  the story or tutorial, or when you cannot yet say what makes a level
  good. Generate from a level you already know is fun: the generator's
  job is to make more like it.
- Keep one hand-made level as seed 0 and as the fallback. It is the
  baseline every test compares against.

## The workflow

1. **Frame.** What changes each run and what stays. Name the hand-made
   level the generator should make more of; if there is none yet, build
   and playtest one first. Confirm it is in the roadmap Now column.
2. **Invariants first.** Write the sentences every level must satisfy,
   then code them as a check that returns a list of problems, plus one
   test per invariant that feeds it a broken level and expects the
   problem. Run it on the hand-made level and record what it finds before
   writing the generator. Typical invariants: the goal and every pickup
   are reachable on foot from the start; pickups are spread out and away
   from the start; no prop sits on another, on the start or on a pickup;
   every patrol point is reachable by the enemy that walks it; there is
   cover or an escape near each objective when the design needs one. A
   level that cannot be finished is a catastrophic failure, not a weird
   one.
3. **Real shapes.** Measure prop footprints and the navigation agent's
   numbers from the engine (log them), and keep a test that compares the
   footprints with the meshes. Reachability is checked against the **same
   shapes the engine uses**. Use the navigation agent's real numbers
   (radius, step height) and a small margin. The player cannot leave the
   level: check it in the engine with a test that walks into every gap,
   door and corner. Run the invariants on your hand-made level too — they
   will find things; decide case by case and write the exceptions into a
   test.
4. **Seed.** One integer seed, your own PRNG, positions on an exact
   lattice, the seed on screen and a `--seed N` flag on the command line.
   Pin a few fingerprints in a test. Use your own small PRNG (a few lines
   of integer math): a language's built-in seeded RNG may not promise the
   same sequence across versions, and engine RNGs are often global state.
   Keep float arithmetic out of the generator's decisions, or keep it
   exact: put positions on a lattice of power-of-two steps so every sum is
   exact. Changing the generator changes every seed players saved or
   shared, so make that a deliberate edit.
5. **Pseudocode** of the generator: skeleton first (path, big pieces),
   then fill; pickups and patrol points picked from the reachable area.
   Then build it engine-free, tunables in one constants block. Place what
   matters most first (the critical path, the big pieces), then fill the
   rest around it; pick spots from the reachable area you computed, not
   from random coordinates, so the checks mostly confirm instead of
   reject.
6. **Retry loop.** Validate, reject, retry with a capped number of
   attempts, fall back to the hand-made level, record why each attempt
   was rejected. Cap the attempts and fall back loudly; a test fails if
   any tested seed falls back. Record why each attempt was rejected and
   look at the tally: it tells you which rule or piece to fix. Retry
   locally (one room, one piece) before throwing away the whole level,
   when pieces are expensive.
7. **Tests.** A property test over hundreds of seeds that prints its count;
   a test that checks the model against the engine's navmesh on a sample
   of seeds. `check`, `test`, `smoke`. Judge the generator by
   distributions, not by looking at a few levels: pick two or three
   metrics (tour length, distance from pickups to patrols, prop count)
   and look at their spread across seeds. Check your model of the world
   against the engine: build a sample of levels in the engine and compare
   reachability with the real navmesh. The model may be stricter than the
   engine (it then only wastes good levels), never looser.
8. **Bots.** Run the scenario bots (see the `game-ai` skill) on the
   hand-made level and on at least 8 generated seeds. If a pillar fails on
   generated levels, tune the generator, not the bots. Expect generated
   levels to break pillars the hand-made level kept: they are new levels
   nobody tuned.
9. **Report.** The invariants, seeds tested and their results, rejection
   reasons, bot results on both kinds of level, bad seeds added to the
   regression list, screenshots of a few generated levels, and what is
   still unverified.

## A bad seed becomes a regression test

Any seed that ever broke an invariant or a bot run goes into a fixed list
the property test always checks, with a comment saying what it broke.

## Hand-made levels: pacing and the art pass

Generated or not, a level is a sequence of beats. For hand-made levels:

1. **Beat chart first:** one row per beat (teach, practice, twist, test,
   rest), what the player learns or proves, the intensity from 1 to 5,
   and roughly how long it takes. Intensity should rise and fall, with
   rest after peaks; a new mechanic is taught where failing is cheap,
   then tested where it matters.
2. **Blockout:** grey boxes and placeholder tiles only, playable end to
   end. Playtest the blockout with one question per beat; move geometry,
   not art.
3. **Lock the layout,** then the art pass: tiles, props, lighting,
   decoration. Art may not change collision or sightlines without a new
   blockout test. Readability first: the path and the danger must read at
   a glance.
4. **Bots on hand-made levels too:** the bot trio catches a skipped beat
   or an exploit the same way it does for generated ones.

## Rules

- Label any claim about engine behaviour **verified** or **unverified**.
  Grade sourced claims by how well they are backed — see
  `docs/game-dev/evidence-ledger.md`.
- A change is not done until `check` and `test` pass.
