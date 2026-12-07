---
name: game-asset-intake
description: "Find, vet and log third-party or AI-assisted assets (music, SFX, art, fonts, 3D, tools): verify the license on the asset's own page and log source plus license before anything enters the repo."
---

# Game Asset Intake

Every asset in the repo has known provenance and a license compatible with
release. Log it before importing — "I will log it later" is how assets
with unknown licenses ship.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its assets-and-licensing workflow and 2D art pipeline rules are
followed here; the kit's download and logging scripts are not reproduced —
logging is a manual row plus an evidence file, and generation goes through
the `game-gen-brief` skill.

## When to use this skill

- The person wants to find or add music, sound effects, sprites, fonts,
  models, or asks "where can I get X".
- Any third-party or AI-assisted asset is about to enter the project.

## A. Finding

1. Clarify the need if vague: mood, genre, length, loopable or one-shot,
   style, palette or resolution, budget.
2. Suggest 3 to 5 options with license notes. Prefer CC0, then CC BY. Say
   clearly which came from the project's resource list and which from a
   live web search.
3. Warn about license traps: non-commercial terms, ShareAlike on
   derivatives, site-specific terms.

To generate instead of find, hand off to `game-gen-brief`, then come back
here to log the result.

## B. Vetting (before anything is used)

1. Open the specific asset page and read its license. Quote the key terms
   in your notes — never assume from the site's reputation.
2. Check: commercial use, modification, redistribution inside a game,
   attribution wording, AI-training clauses, platform restrictions.
3. Unknown or unclear license: do not import for release. Tell the person
   why. Only for a throwaway prototype, and only if the person agrees, it
   may come in marked `PLACEHOLDER` — the release check flags it and it is
   replaced before release.

## C. Logging

1. Add a row to `docs/ASSET_LOG.md` (next free `A-NNNN` ID): type, repo
   path, source URL, author, license, attribution text, AI-assisted
   (`no`, `dev-only`, `pre-generated`, `live`), modified yes/no, date,
   notes.
2. Save license evidence in `docs/licenses/A-NNNN.txt` (text of the
   license or a page summary with URL and date).
3. Import using the naming conventions in the project's engine notes.
4. Mark temporary or non-commercial assets `PLACEHOLDER` in Notes.
5. Report the row added and any attribution that must appear in credits.

## AI-assisted assets

- Write prompts and briefs with `game-gen-brief`, keep style fragments
  consistent, save winning prompts to the Prompt Library.
- Record the generator's account plan or tier at generation time:
  commercial terms often depend on it — flag it for the person to confirm
  in the tool's terms.
- Log the tool, date, prompt summary, and how much hand editing happened.
- Check the tool's terms about commercial use and ownership, and the
  store's current AI disclosure rules before submission.
- Prefer using AI as reference or draft, then redo by hand when the final
  asset needs to be defensible.
- Sort every AI use into the store-disclosure buckets: AI-assisted
  development (nothing AI-made reaches the player), pre-generated content
  (AI-made art, audio, text or voice that ships in the build — disclose),
  live-generated content (a language-model NPC, runtime generation —
  disclose plus describe guardrails). Disclosure is not permission: if an
  asset infringes someone's rights, disclosing it does not make it safe.
  Policies change — re-read the store's live page before submitting.

## 2D art pipeline rules

- Sources live under `assets_src/` (layered files: GIMP, Inkscape, Krita,
  Aseprite, Blender sources); exports the game loads live in the engine's
  assets folder. Exports are rebuilt from sources by a repeatable
  command. Fix the source, then re-export; never paint on an export.
- Pixel art: resize only by whole multiples, with nearest-neighbour
  filtering in the engine. Any other filter invents in-between colours
  and blurs edges.
- Vector art: export at every size the game uses instead of scaling a PNG
  in the engine. Convert text to paths in the SVG, because exports use the
  fonts installed on whichever machine runs the export.
- Palettes: keep the palette in the colour bible; use a hard colour limit
  for pixel art.
- Names: `spr_<thing>_<state>.png`, `ui_<thing>.png`,
  `<name>_sheet.png` plus its layout file. Lowercase, underscores.
- Audio sources: WAV 48 kHz (or 44.1 kHz), 16 or 24-bit. Ship compressed
  (OGG) if size matters. Measure loudness, not peaks, and add short fades
  to avoid clicks. Verify loop points in the engine, not just the editor.
- Every source made from third-party or AI-assisted material gets an
  asset-log row.

## Rules

- Never ship an asset whose license is unknown.
- If the license check cannot be completed (site unreachable, ambiguous),
  say what is unknown and ask the person to decide.
- Never recreate a famous game from screenshots and ship it: the name,
  UI, characters, maps, logos, sounds and art belong to someone else. A
  "clone with a new name" is still a copy if the look is recognizable.
  Use such an exercise only to learn techniques, then apply them to an
  original game.
