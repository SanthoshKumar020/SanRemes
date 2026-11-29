---
name: game-gen-brief
description: "Write ready-to-paste prompts and briefs for external generation tools (image, voice, SFX, music, 3D drafts) that keep one consistent style across dozens of generations, and track what came back."
---

# Generation Briefs

The bot does not make the pixels or audio here. It writes the **brief**,
keeps style consistent across dozens of generations, and tracks what came
back. Consistency is the whole point.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its brief-writing workflow and its job-planning rules (references
first, colour bible, one job per fresh session, price one job before many)
are followed here; the paid generation clients and API tools it assumed are
left out — briefs are text the person pastes into a tool of their choice,
and no key or paid service is ever required.

## When to use this skill

- The person wants to generate art, voice lines, sound effects, music, or
  3D drafts with another tool, or says "make me a prompt for X".
- A set of assets needs one consistent look across many generations.

## The workflow

1. **Read context.** Art and audio direction in the design doc, the style
   fragments in the project's briefs doc, and the asset need (what it is,
   where it is used, technical constraints from the engine notes).
2. **Missing style bible?** If the style fragments are blank, propose them
   first — palette, camera, resolution, mood, references, voice cast, SFX
   character — and get a yes. References before anything: a mood image,
   screenshots of the feel wanted, then in-game mockups. Lock one final
   image per scene. Put the palette (named colours with hex per role:
   ground, sky, light, danger, UI, each faction) into the style fragments
   so every generation prompt carries it.
3. **Pick the tool and category:** image, 3D draft, voice, SFX, or music.
   If the person did not name a tool, recommend one from the project's
   resource list and say why. Tool features and limits change often, so
   mark specifics **(verify)** unless confirmed this session.
4. **Write the brief** using the pattern for that category:
   - Output: 1 primary prompt, then 2 variants that change one thing each
     (so results are comparable).
   - Include technical asks (view angles, background, duration,
     loopability, format) as separate lines.
   - Include a short "reject if" checklist (what a bad result looks like)
     so review is fast.
5. **Batch consistency.** For sets (a character's 12 voice lines, 20 UI
   icons, 15 footsteps), generate a numbered table with the shared prefix
   once and only the varying part per row.
6. **Price one job before many.** Before fanning out paid generation, run
   one, write down what it cost and how long it took, then size the batch.
7. **After generation.** When the person brings results back, review
   against the "reject if" list, suggest prompt tweaks (one change at a
   time), and when something is accepted run `game-asset-intake` to log it
   as AI-assisted with tool, account tier or plan, date, and the prompt
   used.
8. **Save winners.** Add prompts that worked to the Prompt Library table
   in the briefs doc.

## Job planning

- Plan with the strongest model, in its own session: ask for the job list
  (what is built, why, in what order, and the test that proves each job),
  save it to the roadmap, and end the planning prompt with "Ask me
  questions first".
- One job, one fresh session: give it only the job, the docs it needs, and
  the test. A fresh session reads less, makes fewer mistakes, and costs
  less. Wrap up between jobs.
- Every job ends with its tests: `check` and `test` always, plus `smoke`
  or a scripted scenario when the job touches the running game. If it
  fails, only that job goes back.
- Mechanics before art. Plain tiles for levels and placeholder sprites for
  characters first — the game must be playable and fun with placeholders.
- A debug panel early: sliders and presets (lighting, speeds, spawn
  rates), plus god mode, teleport, time of day. Strip it from release.
- Parallel tracks when the work is independent (characters, environment
  props, a grey-box mechanics gym). Bring each into the game only when
  ready, through a preview scene.
- Record cost and time per job in the roadmap's budget and cost log.
- Spend on the brief before the effort level: a long, specific brief at a
  modest effort level usually beats a short prompt at the highest level.

## Rules

- Never put credentials or API keys into prompts or files. Never read
  them.
- Do not write prompts that imitate a named living artist's style, a real
  person's voice, or copyrighted characters. Offer an original descriptive
  alternative.
- Commercial rights often depend on the tool's plan or tier at generation
  time. Record it and flag it **(verify)** for the person to confirm in
  the tool's terms.
- Check the store's current AI-disclosure rules before release
  **(verify)**.
- Scope follows the same control as `game-new-feature`: a new idea that
  serves a design pillar goes to the backlog with a size in production,
  or the Parking lot otherwise — never silently into the current slice.
