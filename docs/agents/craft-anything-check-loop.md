# Craft Anything Check loop in SanRemes

Craft Anything (storytold/craft-anything, MIT OR Apache-2.0) rebuilds a
website, app or game in four steps — Study → Build → Check → Ready — and
this page maps each step onto what SanRemes can do, with and without the
craft-anything engine. Attribution and install notes are in
`third_party/craft-anything/README.md`.

## Workflow mapping

| Craft Anything step | Upstream | In SanRemes |
|---|---|---|
| **Study** | Inspect the original: pages at every width, code, files, how it runs. Clean room reads only what a visitor can see. | A bot studies the target with its own browser and computer tools, or the person supplies a description, screenshots, or a URL. Clean room is the default: nothing inside the original is read. |
| **Build** | A coding agent (Claude Code first, others over ACP) builds a new project in `app/`, in the requested language or engine. | The bot builds in its own workspace, as it does for any other build. No builder is bundled or installed by this wiring. |
| **Check** | `rebuild_check` runs the same checks after each builder turn and lists what differs and what could not be compared. Website checks run at three screen widths; each round is recorded under `checks/`. | `server/build-check/check-loop.ts`: `checkBuild` over supplied observations, `refinePlan` for the next round. See below for what it can and cannot compare here. |
| **Ready** | Open, play or preview the result, or ask for changes and it refines it. | The person opens or previews the build; a change request starts another Build → Check round. |

## The Check loop here

`checkBuild(reference, build, tolerance?)` takes two observations of the
same shape and returns a list of mismatches. `refinePlan(mismatches,
roundsUsed, maxRounds = 2)` turns them into the next builder round: fix
steps ordered missing first, then different, then extra — and it stops when
the rounds are spent or only unresolvable mismatches remain. Unresolvable
mismatches are kept unverified and never retried, exactly as upstream does
when a check says another builder turn cannot resolve a comparison.

### What it can compare with SanRemes's own tools

- **Visible text** (`compareText`): lines in the reference the build
  lacks, and lines the build adds. The reference text comes from the
  target as a visitor sees it (the bot's browser, or text the person
  pasted); the build text comes from the built page or app the same way.
- **Outline** (`compareOutline`): headings and controls in order — a
  missing, extra, or moved item is reported at its position.
- **Measurements** (`compareMeasurements`): named numeric values (widths,
  positions, spacing) within a tolerance in pixels, default 1px. A missing
  measurement is a mismatch, never a pass.

### What needs the craft-anything engine

- **Pixel comparison** (`compareScreenshot`): a screenshot hash only
  proves an exact match. Differing screenshots are reported as differing
  with `resolvable: false` — the loop never guesses at pixels. The
  engine's `web_snapshots_compare` / `web_pixels_compare` do the real
  pixel work, at three screen widths, once `craft-anything-cli` is
  installed and mounted (see `server/craft-anything/craft-anything.ts`).
- **Code-level comparison** (`app_coverage_evaluate`,
  `app_rebuild_claim_check`, function and export diffs): reading the
  original's code is Deep mode, which SanRemes never turns on. A rebuild
  claim is checked against observed behaviour, not against the original's
  source.

## Rules

- Clean-room rebuilds only: layout, style and behaviour from evidence.
  Never copy logos, photos or text unless the person confirms they own
  them or have permission. Never bypass DRM, logins or anti-cheat.
- A check that cannot be made is reported as unverifiable, never as a
  pass and never as a failure.
- Two refinement rounds by default, matching upstream `rebuild --rounds 2`.
  More rounds need the person's word.
