# Claude Swarm (affaan-m/claude-swarm) — attribution

Source: https://github.com/affaan-m/claude-swarm — MIT License,
Copyright (c) 2026 Affaan Mustafa, v0.2.0 (verified 2026-11-29). The
full license text lives upstream; no Claude Swarm code is copied
into this repo.

Claude Swarm is a multi-agent orchestrator for Claude Code (Python,
Claude Agent SDK, Anthropic key). SanRemes ports its patterns only:
the design doc `docs/teams/swarm-orchestration.md` maps each pattern
(decompose into a dependency graph, parallel execution, file locking,
hard budget enforcement, per-agent cost tracking, smart model
selection, quality gate, session replay) to SanRemes, marking what
exists and what is still a gap. The runnable form is the **Swarm Run**
prebuilt System (`system-swarm-run` in `server/systems/prebuilt.ts`).

## What was deliberately NOT included

- **No orchestrator code, DAG type, scheduler, file locks, replay
  player, or dashboard.** Those are engine work, not a doc.
- **No YAML topology format.** A saved Team plus a System already
  covers it.
- **No Python, no Claude Agent SDK, no Anthropic key requirement.**
  The System is instructions for SanRemes's own Chief + team bots.
