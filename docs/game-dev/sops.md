# SOP index

Source: adapted from the claude-code-game-kit `core/docs/sop/`
(https://github.com/affaan-m/claude-code-game-kit, MIT).

## Where the SOPs live

The SOPs live inside the game skills, not as separate files. A SOP
as a standalone document is easy to read once and never open again;
folded into the skill that does the work, it is read every time the
work runs. This index is the map: one line per SOP, the skill that
carries it, and nothing else. The full SOP text is in the skill.

| SOP | Subject | Carried by |
|---|---|---|
| SOP-01 | Feature workflow — ship small working slices with a trail | `game-new-feature` |
| SOP-02 | Bug workflow and systematic troubleshooting | `game-bug-hunt` |
| SOP-03 | Playtest and tuning | `game-playtest-report` |
| SOP-04 | Assets and licensing | `game-asset-intake` |
| SOP-05 | Git — safe history, no binary bloat, no leaked secrets | `game-publish-repo` |
| SOP-06 | Build and release | `game-release-check` |
| SOP-07 | Session hygiene — start warm, end warm, one task per session | `game-start-session`, `game-end-session` |
| SOP-08 | Scope control — pillars, parking lot, Now capped at 3 | `game-new-feature` |
| SOP-09 | Testing — the pyramid from static checks to playtests | `game-new-feature` |
| SOP-10 | Performance — profile, change one tunable, re-measure | `game-perf-pass` |
| SOP-11 | 3D models and animation pipeline | `game-model-pipeline` |
| SOP-12 | Job plan, fresh sessions, model roles, and budgets | `game-start-session` |
| SOP-13 | Publish to GitHub | `game-publish-repo` |
| SOP-14 | Game AI — enemies, NPCs, companions | `game-ai` |
| SOP-15 | Language models in your game — cloud and local | `game-ai` |
| SOP-16 | 2D art pipeline — GIMP, Inkscape, sprite sheets | `game-model-pipeline` |
| SOP-17 | Procedural generation — levels made while the game runs | `game-procgen` |

## Not imported

SOP-18 game feel, SOP-19 front-end and settings, SOP-20
accessibility, SOP-21 shipping on Steam and itch.io, SOP-22
balancing and economy, SOP-23 marketing and SOP-24 shaders were
not imported: no skill in the ordered scope carries them. See
`third_party/claude-code-game-kit/README.md`.
