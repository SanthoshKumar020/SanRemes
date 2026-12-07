---
name: game-gdd-sync
description: "Reconcile the game design doc, roadmap and architecture doc with what the game actually is right now: a delta report, a pillar audit and a scope audit, with edits applied only after the person agrees."
---

# GDD Sync

Reconcile the docs with the game. Tone: honest, not harsh. Point out creep
plainly.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its scope-control ritual and delta-report shape are followed
here; the Claude Code commands and subagent names it assumed are replaced
with plain conversation.

## When to use this skill

- At milestones, when scope feels fuzzy, when the person says "update the
  docs" or feels scope creep.
- Whenever the roadmap and the game disagree about what exists.

## The workflow

1. Read `docs/GDD.md`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`. Skim
   the code layout for what exists (a read-only review — search the code,
   do not change it).
2. Produce a **delta report**:
   - Built but not in the design doc
   - In the design doc but not built (and not on the roadmap)
   - Design-doc statements now contradicted by the game
   - Architecture rows that are stale
3. **Pillar audit.** For each Now/Next item and each built system, which
   pillar does it serve? List the orphans.
4. **Scope audit.** Current tier, content counts vs the MVP list, Now
   column size (cap 3), timeboxes blown. Does the design doc's `Current
   tier:` match the game? If the tier's "Done means" looks met, suggest
   moving to the next tier; in production, compare
   `docs/PRODUCTION.md` (backlog, content progress) with what exists.
5. **Propose edits as a short list.** Apply them only after the person
   agrees (or if they asked to just do it). After applying, set
   `> Last reviewed:` in `docs/GDD.md` and `docs/ARCHITECTURE.md` to
   today.
6. Move cut features to the design doc's "Out of scope" with a one-line
   reason. Move loose ideas to the roadmap Parking lot (in production,
   pillar-serving ideas go to the production backlog with a size).

## Scope control (the rules this ritual enforces)

- Three pillars in the design doc. Features that serve none get parked.
- Parking lot in the roadmap. A new idea appears: add one line there,
  return to the current task. No debate, no code.
- Now column capped at 3. Starting a fourth means finishing or explicitly
  dropping one.
- Timeboxes. Every Now item has a box (sessions or hours). Blowing the box
  triggers a decision: cut scope, extend once with a reason, or park.
- Scope tiers (Toy, Vertical slice, MVP / Release, Stretch) in the design
  doc. Do not start a tier until the previous one is done.
- Vertical slice before content. Prove the loop is fun and the pipeline
  works before making 20 levels.
- No deadlines. Milestones are defined by scope and exit criteria, and
  progress is counted in items and content.
- A tier line that never moves makes the bot reject work that is already in
  scope — move it as soon as the game does.
- In production, every milestone ends with a playtest, and a system that
  stops being fun goes "back to prototyping" (a toy again) while the rest
  of the game carries on.
- Capture a cool tangent in the Parking lot with one line of "why it
  excites me". It is saved, not lost.
- Prefer finishing a small complete thing over an ambitious unfinished one.
  A shipped jam-size game counts.

## Warning signs

- Adding systems before the core loop is fun.
- More than 3 items in Now.
- Rewriting the engine layer instead of making levels.
- Content list growing faster than completed content.
