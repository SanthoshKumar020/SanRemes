---
name: game-release-check
description: "Run the pre-release checklist for a playtest build, demo or store release: clean build, version, debug flags off, licenses and credits, saves, input, accessibility, performance — every item PASS, FAIL or UNKNOWN with evidence."
---

# Release Check

Work through each item. For each give **PASS**, **FAIL**, or **UNKNOWN**
with evidence (file, command output). Never mark PASS from assumption.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its build-and-release workflow and git practice are followed
here; the kit's dev script and packaging commands are described only as
the project's own commands, and its engine-specific export notes are
summarised generically.

## When to use this skill

- The person says they are preparing to ship, cut a build, upload to a
  store, or asks "are we ready".

## The checklist

1. **Build.** Clean from a clean state, then `check`, `test`, `smoke`,
   then the project's release/packaging command. All pass from a clean
   state. A project with no tests yet reports that as UNKNOWN, not PASS.
2. **Version.** Follows semantic versioning: 0.x before launch, 1.0.0 at
   full release, MINOR for big steps, PATCH for tweaks. It lives in one
   place, is shown in game, matches the tag and the save files. A MINOR
   bump resets PATCH to 0; a MAJOR bump resets both. Pre-release builds
   get release-candidate suffixes (`1.0.0-rc.1`), playtest builds a dated
   tag (`playtest-YYYYMMDD`). Bump the version in the same commit as the
   change-log entry, and only when a build goes to someone.
3. **Debug off.** Cheat keys, debug overlays, verbose logs, test levels
   not reachable in release. Export filters exclude tests, tools and
   source folders — the default "export all" ships them. Search the code
   for debug flags and list any that ship enabled.
4. **Credits.** The credits file and the third-party licenses file match
   the asset log; the check fails on an asset with no license or a
   `PLACEHOLDER` row. Both files ship with the build.
5. **Assets and licenses.** Every third-party, AI-assisted or shipped
   media file (art, audio, fonts, models) maps to a row in
   `docs/ASSET_LOG.md`. No `PLACEHOLDER` rows remain. License evidence
   exists. Generate or update `CREDITS.md` from the log with required
   attributions.
6. **Third-party licenses.** Engine, middleware, fonts, libraries.
   Required notices shipped. Engine terms: check the current terms for
   the engine in use **(verify)** — royalty reporting thresholds and plan
   tiers change.
7. **Saves and settings.** Save version field present, load of an older
   save tested, settings persist (audio, display mode, key bindings).
8. **Input.** Keyboard-only and gamepad-only can complete the game,
   remapping works where promised, prompts match the device in use (no
   keyboard glyphs while a gamepad is active).
9. **Accessibility.** Subtitles on by default with speaker names, about
   two lines of 40 characters and an adjustable background; captions for
   important sounds; smallest text at least 18 px at 1080p; text scales to
   200%; nothing carried by colour alone; every action remappable, no
   required holds; separate volumes and mono; shake and full-screen
   effects with an intensity and an off switch, reduce motion works; no
   more than three full-screen flashes in any one second; difficulty
   changeable in play. Evidence: screenshots at text 200% and with
   subtitles at the largest size, a recorded burst of the brightest
   effect.
10. **Shell scenarios.** Changing settings changes the settings file, a
    crash writes a crash file, telemetry writes nothing before consent.
11. **Performance.** Budget met on min spec (see the `game-perf-pass`
    skill), numbers recorded.
12. **Logging.** Errors go to a log file, location documented, no personal
    data logged.
13. **Store readiness.** Store capsules at the listed sizes with logo only,
    at least five gameplay screenshots of 1920x1080 or more, accessibility
    options listed in the description; page assets, description, AI-content
    disclosure if applicable (built from the `pre-generated` and `live`
    rows of the asset log plus any AI-made store art), age rating or
    content questionnaires, privacy policy if data is collected. Mark
    store-policy items **UNKNOWN: verify current requirements** unless
    confirmed against the store's current documentation this session.
14. **Artifact test.** Run the packaged build, not the editor. Fresh
    machine or clean user profile if possible.

## Git practice that backs this up

- `main` is always buildable. Work on `feat/<name>`, `fix/<name>` or
  `chore/<name>` branches; small commits, one idea each.
- Never commit build output, engine cache folders, `.env`, keys, or
  platform signing files. Large binaries go through Git LFS.
- Tag builds: `vMAJOR.MINOR.PATCH`, plus `playtest-YYYYMMDD` for tester
  builds.
- Before committing: `check` and `test` pass, no `PROTOTYPE:` hacks
  sneaking into `main`.

## After the release

- Freeze scope at the release-candidate cut. Only bug fixes after it; new
  ideas go to the Parking lot.
- Tag and archive: tag the commit, archive build artifacts and debug
  symbols, record versions in the handoff.
- Hotfix flow: a crash or save-breaking bug gets a PATCH release from a
  branch off the release tag, with only that fix, the same release check,
  then a merge back. Upload to a beta branch first, play it, then set it
  live by hand.
- Patch notes for every release, in players' words, newest first: what
  changed for them, known issues, thanks for reports. Post them where
  players are.
- Read every review in the first weeks; reply to bug reports with the fix
  version. Refund reasons are a bug list. Do not argue with reviews.
- Saves across updates: every update loads every older save version; a
  save from a newer build is never overwritten.

## Output

A table of results, a short list of blockers, and a recommended order to
fix them.
