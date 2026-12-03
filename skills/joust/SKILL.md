---
name: joust
description: "Race two or more helpers over the same task, score every output against checks stated up front, and keep only the best. Use when the person asks which helper did a task best, or wants the best of several tries kept."
---

# Joust

Helpers race. Only the best is kept. The checks are stated before the race,
not invented after it.

Source: adapted from the Hermes Joust plugin pattern
(`mrnetwork0001/Joust`), MIT license. The pattern is the idea only — helpers
race, only the best is kept. The code is SanRemes's own (`server/joust.ts`).
The model-race anchor moved here because the arena-skill repo has no license
file and is skipped.

## How a race works

1. The task goes to every entrant, unchanged. Same task, same wording, no
   head start.
2. Every output is scored against the task's checks — the checks the person
   (or the task author) named up front. Built-in checks cover the common
   cases: output contains a string, excludes a string, is at least N
   characters, parses as JSON, and carries no placeholder text (TODO, FIXME,
   lorem ipsum, `[placeholder]`).
3. Highest score wins. A tie breaks on latency (faster wins), then on entry
   order. A helper that throws scores zero and fails every check; it never
   takes the race down with it.
4. The receipt names the winner, every entrant's score with passed and failed
   checks, latency, and cost, and the kept output. When every entrant scores
   zero, nothing is kept and the receipt says so.

## State the checks first

A race without checks is a coin flip. Before running one, write down what
"good" means for this task: what must be present, what must be absent, and
what shape the output must be in. Two or three checks are usually enough;
more checks than that usually means the task itself is unclear.

## What a joust never does

- It never keeps a loser. Only the winning output is kept; the rest stay in
  the receipt for the record.
- It never re-scores after the fact. New checks mean a new race.
- It never gates a close. This is an eval for picking the best output, not a
  review gate — the Shadow Army gate is what blocks a close, and the Shadow
  eval is what A/B-tests a second model on real prompts. A joust picks
  between helpers on one task; it does not pass or fail code.
- It never calls a live model to prove the pattern. Fixtures in
  `server/joust.test.ts` are the proof; a live race needs the person's
  explicit go-ahead.

## When to use this skill

- The person asks which helper did a task best, or wants the best of several
  tries.
- Two approaches both look plausible and the person wants them raced instead
  of argued about.
- A task has clear pass/fail checks and the person wants the winning output
  kept with its receipt.
