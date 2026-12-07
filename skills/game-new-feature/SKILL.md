---
name: game-new-feature
description: "Build a new gameplay feature or system prototype-first: frame it, check it serves a design pillar, plan in pseudocode, prove it ugly, then refine, test and document."
---

# Game New Feature

Ship small, working slices of the game with a trail a stranger can follow.
One vertical slice at a time, smallest playable step first.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its feature workflow, scope-control rules and git practice are
followed here; the Claude Code commands and slash-command triggers it
assumed are replaced with plain conversation, and the kit's dev script is
described only as the project's own check/test/smoke commands.

## When to use this skill

- The person asks to add, implement or build something new: a mechanic, an
  enemy, a UI screen, a system.
- A feature idea needs shaping before any code is written.

## The workflow

1. **Frame.** Restate the feature in one sentence and a "done when"
   (observable behaviour in the running game). Check the ROADMAP Now
   column. Not there? Offer to park it, or ask if they want to swap
   something out. Scope follows the design doc's current tier: in
   production, a pillar-serving idea goes to the `docs/PRODUCTION.md`
   backlog with a size, never silently into this slice. If the person
   keeps asking for work beyond the current tier, ask whether the tier is
   done and offer to move to the next one.
2. **Pillar check.** Name the design pillar it serves. If none, it goes to
   the ROADMAP Parking lot unless the person explicitly overrides; record
   the override in the roadmap.
3. **Pseudocode and plan.** High-level pseudocode, modules and files
   touched, data needed, risks, and a short why. Wait for a nod unless the
   request was already precise. An architecture-level change also gets an
   architecture decision record (see the `game-adr` skill).
4. **Engine facts.** Read the project's engine notes for conventions and
   gotchas. Verify any engine API planned against the installed version or
   its docs; label unverified items and test them before relying on them.
5. **Prototype.** The smallest ugly version that proves it works in the
   running game. Grey boxes for levels, placeholder art for characters and
   key objects: art comes after the loop is fun. Mark it `PROTOTYPE:`.
   Hardcode first. Run `check`.
6. **Tunables and debug.** Move numbers to data or constants. Add a debug
   toggle or log channel. Never hide a magic number in code.
7. **Refine.** Modularize, add error handling, remove prototype hacks. One
   change at a time, `check` after each.
8. **Test.** Unit tests for engine-free logic (`test`), `smoke` if boot or
   content loading changed. A change is not done until `check` and `test`
   pass.
9. **Docs.** Update the architecture doc's system table, and the design
   doc if the design moved.
10. **Close out.** Tick the roadmap item, add a `docs/TROUBLESHOOTING.md`
    entry if a trap cost real time, and note anything the person must try
    by hand in the running game.
11. **Report.** What was built, how to see it in the game, what is tunable
    and where, what is left.

## Scope control

- Three pillars in the design doc. Features that serve none get parked.
- The Now column is capped at 3. Starting a fourth means finishing or
  explicitly dropping one.
- Every Now item has a timebox (sessions or hours). Blowing the box
  triggers a decision: cut scope, extend once with a reason, or park.
- Do not start a tier until the previous one is done. Prove the loop is
  fun and the pipeline works before making twenty levels.
- New ideas that pop up mid-task go to the Parking lot (in production: the
  backlog), not into this feature.
- Milestones are defined by scope and exit criteria; progress is counted
  in items and content, never in dates.

## Git practice

- `main` is always buildable. Work on `feat/<name>`, `fix/<name>` or
  `chore/<name>` branches.
- Small commits, one idea each. Message: `type(scope): summary` plus a body
  explaining why.
- Never commit build output, engine cache folders, `.env`, keys, or
  platform signing files. Large binaries (art source, audio masters, 3D,
  engine assets) go through Git LFS, set up before the first commit.
- Before committing: `check` and `test` pass, no `PROTOTYPE:` hacks
  sneaking into `main`, roadmap and handoff reflect reality.
- Several agents in one working tree: each stages its own files by name
  (never add everything at once), and none stashes, hard-resets or deletes
  worktrees in the shared tree. Prefer giving each parallel agent its own
  worktree.
- Recovery: undo a commit but keep changes with a soft reset; discard one
  file's changes with restore; find which commit broke it with bisect;
  rescue a lost commit from the reflog.
