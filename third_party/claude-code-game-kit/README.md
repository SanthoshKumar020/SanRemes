# claude-code-game-kit (affaan-m/claude-code-game-kit) — attribution

Source: https://github.com/affaan-m/claude-code-game-kit — MIT License.
The full license is in `LICENSE` in this directory (copied verbatim from
the upstream repository, verified 2026-11-29). The upstream copyright
holder is `er2oneousbit`; the author is Affaan Mustafa (GitHub
`affaan-m` / `Er2oneousbit`).

The kit is a Claude Code skill pack for solo game development: 17 of its
skills, its five subagent roles, its SOPs and its evidence-ledger
practice. SanRemes adapts the ideas into its own voice and rewrites
anything that assumes another runtime (Claude Code slash commands,
hooks, settings files, kit helper scripts). No file from the kit was
copied into the repo and no kit script was run. Every adapted piece
keeps a "Source: adapted from claude-code-game-kit" line with the
upstream URL and the MIT license note.

## What was adapted

### Skills (17) — `skills/<id>/`, each with `SKILL.md` + `manifest.json`

- **Session:** `game-start-session`, `game-end-session`
- **Build:** `game-new-feature`, `game-bug-hunt`, `game-stuck`,
  `game-perf-pass`, `game-release-check`
- **Playtest and issues:** `game-playtest-report`,
  `game-triage-issues`
- **Assets and models:** `game-asset-intake`, `game-gen-brief`,
  `game-model-pipeline`
- **Design and docs:** `game-adr`, `game-gdd-sync`
- **Publish:** `game-publish-repo`
- **AI and generation:** `game-ai`, `game-procgen`

### Game Dev Team System — `server/systems/prebuilt.ts`

The 15th prebuilt System, **Game Dev Team**
(`system-game-dev-team`): the Chief (game lead) plus five roles
adapted from the kit's subagents — Code Reviewer, Build Doctor,
Design Critic, Playtest Analyst and Researcher — working the
start-session → plan → vertical slice → check and test gate →
playtest → release-check → publish loop, with Godot 4 as the
default engine for this machine.

### Docs — `docs/game-dev/`

- `evidence-ledger.md` — the grading scale for sourced claims and
  the ledger table format, adapted from the kit's `docs/EVIDENCE.md`.
- `sops.md` — index of SOP-01..17, each carried by its game skill.
- `asset-licenses.md` — the asset-intake license log and the rule
  that an asset with an unknown or non-redistributable license
  never ships.

## What was deliberately NOT included

- **ElevenLabs / Fish Audio clients** — the kit's voice-generation
  clients are paid-service integrations; SanRemes generates no
  voice for games and the user wants free tooling only.
- **RPG Maker MZ overlay** — an untested proof of concept in the
  kit (built against a fake project, never run against MZ). Not
  imported until it is verified against a real project.
- **Claude Code hooks and settings** — the kit's hooks, settings
  files and slash-command wiring assume the Claude Code runtime.
  SanRemes has its own System and skill mechanism; the behaviour
  was rewritten, the mechanism was not carried over.
- **Kit skills not imported:** `dotwork` (a local pixel-art tool
  that needs a specific ComfyUI setup on one machine),
  `file-issue`, `game-feel`, `game-shell`, `make-character`,
  `next-tier`, `shader`, `token-audit` — outside the ordered scope
  of the 17 skills above.
- **SOP-18..24** — game feel, front-end and settings,
  accessibility, shipping on Steam and itch.io, balancing and
  economy, marketing, shaders. The SOPs are not separate files in
  SanRemes (they live inside the skills); these seven were not
  imported because no skill carries them in the ordered scope.
