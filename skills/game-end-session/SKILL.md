---
name: game-end-session
description: "Wrap up a game-dev session: verify checks pass, update the roadmap and handoff, and flag uncommitted work."
---

# Game End Session

Close the paperwork so the next session starts warm. Never claim tests pass
without having run them this session.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its wrap-up order (verify, record, update the roadmap and handoff)
is followed here; the Claude Code commands it assumed are replaced with
plain conversation.

## When to use this skill

- The person says they are done, wants to switch tasks, or asks for a
  handoff.
- A task is finished and committed and the next one should start fresh.

## The workflow

1. **Verify.** Run the project's `check` and `test` commands. Run `smoke`
   too if boot or scenes/levels changed. Record results honestly,
   including failures. A run where nothing ran (no tests exist yet) is a
   gap to note in the handoff, not a pass.
2. **List uncommitted work.** `git status --short` and `git diff --stat`.
   Do not commit unless asked.
3. **Update `docs/ROADMAP.md`.** Tick finished items, move new ideas into
   the Parking lot, add a line to Done (newest first). In production, also
   update the `docs/PRODUCTION.md` backlog statuses and content progress,
   and put new pillar-serving ideas in its backlog with a size. If the
   current tier's "Done means" now looks met, say so and suggest moving to
   the next tier.
4. **Rewrite `docs/HANDOFF.md`** (keep it under about 60 lines). Update
   **Last updated** (today) and **Branch / commit**, then keep these
   headings, filling each:
   - `## Where we are`
   - `## What changed last session` (facts, file names; this session
     becomes "last session" for the next one)
   - `## Current task`
   - `## Next step (specific, first action)` (one a fresh session can
     start on immediately)
   - `## Open questions / decisions pending`
   - `## Known broken or flaky` (with how to reproduce)
   - `## Commands that matter right now`
   - `## Context a fresh session needs` (only what is not in other docs)
5. **Record expensive bugs.** If a bug cost 30 or more minutes, add a
   `docs/TROUBLESHOOTING.md` entry.
6. **Record decisions.** If a technical decision was made, make sure an
   architecture decision record exists (see the `game-adr` skill).
7. **Final message: 3 to 6 lines.** What got done, what is next, anything
   uncommitted.

## Rules

- A change is not done until `check` and `test` pass.
- Do not tell the person to stop, rest, or leave. Just wrap up the
  paperwork.
