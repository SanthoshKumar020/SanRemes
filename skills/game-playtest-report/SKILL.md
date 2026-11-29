---
name: game-playtest-report
description: "Turn playtest notes, quotes or telemetry into a structured log entry and concrete tasks: observations apart from opinions, pain points ranked, each mapped to a tunable and a cheap experiment."
---

# Game Playtest Report

Turn "feels off" into specific, testable changes. Play the build, write
what actually happened, file issues from evidence.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its playtest and tuning workflow is followed here; the Claude Code
subagent names and slash commands it assumed are replaced with plain
conversation.

## When to use this skill

- The person pastes tester feedback, describes a playtest, or says
  "people said...".
- The person's own notes after playing ("I like X, Y bugs me") — those
  need no interview: the tester is the person, the build is the current
  commit, the question is "is it fun yet?". Log them and go straight to
  the ranked list.

## The workflow

1. **Ask for anything missing:** build or commit, tester, duration, the
   question being tested. Do not invent it. Pick a question before the
   session ("Is the first jump readable?"). Playtests without a question
   collect noise. While the tester plays, stay quiet: note what they do,
   not what they say they will do. Record exact quotes.
2. **Log it.** Add an entry to the top of `docs/PLAYTEST_LOG.md` using its
   template. Keep **observations** (what happened) apart from **opinions**
   (what they said they felt). Keep exact quotes verbatim.
3. **Rank pain points** by severity and by how many testers hit them.
   Blockers first.
4. **For each top pain point propose:**
   - the likely underlying cause (hypothesis, not fact)
   - which **tunables** could change it (name the actual data or constant
     if known)
   - the cheapest experiment to test it
5. **Create roadmap items** for anything bigger than a tuning change. Park
   low-value suggestions with a reason.
6. **If telemetry files exist,** summarize them (deaths with position,
   time per section, quits, inputs per second, logged to a text or CSV
   file in debug builds) and fold the summary in.
7. **Output:** the log entry, the ranked list, and the proposed first
   experiment.

## Translating feel into tunables

"Jump feels floaty" becomes gravity, jump velocity, fall multiplier,
coyote time, buffer time. Change one tunable at a time, replay, compare.
Keep before/after numbers in the log.

## Feel checklist

- Input latency and responsiveness, buffering and coyote time where
  relevant.
- Audio and visual feedback for every player action.
- Camera behaviour, screen shake limits, readability of hazards.
- Difficulty ramp and recovery time after failure.

## Rules

- Do not treat a tester's proposed solution as the requirement. Dig for
  the problem they are reacting to.
- Do not explain the game to the tester mid-play.
- A finding is either fixed, converted to a roadmap item, or consciously
  rejected with a reason.
- Reports from GitHub Issues go through the `game-triage-issues` skill,
  which applies this same discipline to public reports.
