# ECC (affaan-m/ECC) — attribution

Source: https://github.com/affaan-m/ECC — MIT License, Copyright (c)
2026 Affaan Mustafa. The full license is in `LICENSE` in this directory
(copied verbatim from the upstream repository, v2.2.3, verified 2026-11-29).

ECC is a content library and a set of patterns for CLI coding harnesses,
not code to embed. SanRemes adapts selected ECC content into its own
voice and rewrites anything that assumes another runtime (Claude Code
hooks, slash commands, harness paths). Every adapted piece keeps a
"Source: adapted from ECC" line with the upstream URL and the MIT
license note.

## What was adapted

### Skills (20) — `skills/<id>/`, each with `SKILL.md` + `manifest.json`

- **Cost:** `cost-tracking`, `token-budget-advisor`,
  `prompt-caching-strategy`, `cost-aware-llm-pipeline`
- **Security:** `security-review`, `security-scan`,
  `agent-security-hardening`, `safety-guard`
- **Workflow:** `tdd-workflow`, `verification-loop`,
  `continuous-learning` (adapted from ECC's v2 skill; v1 is deprecated
  upstream and was not adapted)
- **Team / research:** `team-agent-orchestration`, `team-builder`,
  `council`, `deep-research`, `search-first`
- **Eval:** `operator-approval-loop`, `eval-harness`, `skill-scout`,
  `skill-stocktake`

Covered by `skills/ecc-skills.test.ts` (manifest valid, id matches
folder, discovered by `loadBundledSkills`, frontmatter present,
attribution present).

### ECC agents — TODO (next commit in this workstream)

Up to 10 non-duplicate ready-bot templates in
`src/lib/agency-bots/ecc.ts`, de-duped against the 34 agency-agents
templates.

### ECC workflow loop System — TODO (next commit in this workstream)

One prebuilt System ("Workflow Loop") in `server/systems/prebuilt.ts`
from the ECC loop plan → test → implement → review → verify → remember →
improve.

### AgentShield — evaluated, NOT added

The scanner is the separate npm package `ecc-agentshield`, not part of
the ECC repo (the repo holds only the roadmap
`docs/architecture/agentshield-enterprise-research-roadmap.md` and an
example policy). Evaluated 2026-11-29: `ecc-agentshield` v1.6.0 is a
Claude Code setup scanner, not a clean fit for SanRemes — SanRemes
already has its own repo secret scanner (`scripts/secret-scan.mjs`) and
the `security-scan` skill adapts AgentShield's check set. No dependency
was added.

## What was deliberately NOT included

- **ECC Pro** — paid ($19/seat/mo hosted GitHub App). Never a SanRemes
  feature.
- **Skills dropped with reasons:** `token-card` (needs another harness's
  session logs and `@tokenchit/cli`; heuristics folded into
  `token-budget-advisor`); `context-budget` (live meter is Codex/Claude
  Code slash commands only; heuristics folded into
  `token-budget-advisor`); `continuous-learning` v1 (deprecated upstream);
  `unified-memory` (needs the `ecc-universal` runtime + Memory Vault MCP;
  SanRemes shared context is its memory system + handoffs);
  `video-editing` (overlaps SanRemes's ffmpeg / ghost-editor /
  motion-graphics skills; depends on paid services and taste skills not
  imported); `remotion-video-creation` (index-only skill pointing at 29
  rule files; the Remotion route is already covered by the motion-graphics
  skill); `agent-eval` (compares external coding CLIs via an external
  tool; SanRemes evaluates its own bots — see `eval-harness`);
  `delivery-gate` (Claude Code Stop-hook mechanism; the same gates are
  enforced in SanRemes via the pre-push check + `verification-loop`).
- **Agent dropped:** `architect` — duplicates the agency import's
  Software architect (Blueprint) and Backend architect (Bedrock).
