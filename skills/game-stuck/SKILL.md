---
name: game-stuck
description: "Break out of a debugging or design loop: stop editing, attack the most-trusted assumption, shrink the repro, and present three genuinely different next moves."
---

# Game Stuck: change the angle

Stop making edits. Do this instead. Being stuck is normal — the fix is a
new angle, not a bigger hammer.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its fresh-perspective checklist is followed here; the Claude Code
subagent names it assumed are replaced with asking the bot to run a
read-only investigation, and its slash-command trigger is replaced with
plain conversation.

## When to use this skill

- 3 attempts have failed, the person says "I'm stuck" or "this makes no
  sense", or the work is repeating the same idea.
- A bug hunt has burned three hypotheses without progress.

## The workflow

1. **Write the ledger.** Every hypothesis tried, the one change made for
   each, and the exact result. If there is no ledger, reconstruct it and
   say what is uncertain.
2. **List assumptions** the whole effort rests on: is the right file
   loaded, is the build stale, is this the branch and engine version we
   think, is the input what we think. Pick the assumption trusted most
   and try to prove it false with a direct check.
3. **Boring checklist.** Clean rebuild, cache or import folder reset,
   correct scene or level loaded, correct config, different machine or
   user profile, last known good commit.
4. **Invert the problem.** Instead of "why does X fail", ask "what would
   have to be true for X to work?" and check each condition.
5. **Shrink.** Build the smallest standalone repro (a new empty scene, a
   20-line test). Does it fail there? That splits the world in two.
6. **Change the layer.** If the search has been in game code, look at
   input data, timing and init order, engine settings, platform
   differences, threading, or the asset import.
7. **Outside view.** Ask for a read-only investigation with the exact
   error text and engine version, for known issues in the engine's issue
   tracker and docs. Report findings labelled **verified** or
   **unverified**.
8. **Present 3 genuinely different next moves** (not variations of the last
   one), with the cheapest check for each, and recommend one.

## Rules

- Explain the system out loud from first principles, written down. A
  rubber-duck explanation in text catches what staring at code misses.
- Paste exact error text. Paraphrased errors lose the clue.
- Tone: calm, a little wry. Do not tell the person to take a break — just
  give them a new angle.
