---
name: game-start-session
description: "Get oriented at the start of a game-dev session: read the handoff and roadmap, check git state and project health, and propose the first task."
---

# Game Start Session

Get oriented in under a minute without reading the whole repo. One task per
session: finish it, wrap up, then start fresh for the next one.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its session shape (handoff, roadmap, health check, first task) and
its hygiene rules (lean context, verify engine claims, one task at a time)
are followed here; the Claude Code hooks and slash commands it assumed are
replaced with plain conversation.

## When to use this skill

- The person starts a work session on a game, says "let's get going",
  "where were we", or "what's next".
- A fresh conversation picks up a game project that already has docs.

## The workflow

1. **Read the handoff and the plan.** Read `docs/HANDOFF.md` and the **Now**
   section of `docs/ROADMAP.md`. If either is already in context, do not
   re-read it. Do not summarize the whole design doc — the person knows
   their game.
2. **Check git state.** If the folder is a repository, run `git status
   --short` and `git log --oneline -5`; note the branch and any uncommitted
   work. If there is no git history yet, say so and carry on.
3. **Run the health check.** Run the project's own `check` command (the
   project's dev script — the check/test/smoke/build/run/clean/doctor set
   the project defines). If it fails, report the failure first, before any
   new work.
4. **Report back, tight:**
   - **State:** one or two sentences (what works, what is in flight), and
     the design doc's current tier. In production, add milestone and
     backlog counts from `docs/PRODUCTION.md` — counts only, never dates.
   - **Health:** check result, uncommitted files.
   - **Proposed first task:** from the handoff's "Next step" or the
     roadmap's Now column, with a one-line "done when".
   - **Questions:** only if something is genuinely ambiguous or missing.
5. **Wait.** Do not start editing until the person gives a go-ahead or a
   different direction.

## Rules

- If the handoff is older than the last commits, say so and ask whether to
  trust it.
- Keep the working context lean: details live in `docs/` and get pulled in
  only when the task needs them. Wide searches and reviews go to a
  subagent, which returns a summary, not a file dump.
- Ask for pseudocode and a plan before big edits — cheaper to fix a plan
   than a diff.
- Label any claim about an engine API **verified** (checked against the
  installed version or its docs this session) or **unverified** (from
  memory). Unverified claims get tested before they go into the codebase.
- If the work starts repeating itself or contradicting earlier decisions,
  write the handoff, close the session, and restart fresh.
- No lectures. Be brief.
