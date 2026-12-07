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

### ECC agents (10) — `src/lib/agency-bots/ecc.ts` + `ecc-bots.test.ts`

Ready-bot templates, de-duped against the 34 agency-agents templates
(`src/lib/agency-bots/agency-bots.test.ts` still asserts exactly 34):
`ecc-harness-optimizer`, `ecc-silent-failure-hunter`, `ecc-spec-miner`,
`ecc-loop-operator`, `ecc-performance-optimizer`, `ecc-agent-evaluator`,
`ecc-conversation-analyzer`, `ecc-tdd-guide`, `ecc-planner`,
`ecc-code-explorer`. Each carries a manifest entry (division, Lucide
icon, brand colour, upstream source `agents/<name>.md`).

**Not live yet.** They become ready bots the same way the agency
templates do: spread `ECC_READY_BOTS` into `READY_BOTS` in
`src/lib/ready-bots.ts` (see the header comment in `ecc.ts`). They are
deliberately NOT added to `src/lib/agency-bots/index.ts`.

**Dropped:** `architect` — duplicates the agency import's Software
architect (Blueprint) and Backend architect (Bedrock). Per-language
reviewers and build-resolvers were skipped for the same reason.

### ECC workflow loop System — `server/systems/prebuilt.ts`

The 6th prebuilt System, **Workflow Loop** (`system-workflow-loop`):
plan → test → implement → review → verify → remember → improve, in
SanRemes terms (TDD, the six-phase verification loop, AGENTS.md /
memory for the remember step). `server/systems/store.test.ts` updated
from five to six prebuilt Systems; the registry health total in
`server/routes/registry.test.ts` is now derived from
`PREBUILT_SYSTEMS.length` so the next System does not break it.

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
