---
name: continuous-learning
description: "Turn a session's lessons into durable knowledge: small learned rules with a confidence score, kept in the project's memory, promoted into skills when they prove out. Use when capturing lessons from a session, reviewing what was learned, or promoting a lesson into a skill."
---

# Continuous Learning

Turn what a session taught into knowledge that survives the session. A
lesson is a small, atomic rule with a confidence score — not a paragraph of
reflection, and not a rule the session never actually proved.

Source: adapted from ECC's continuous-learning-v2 skill
(https://github.com/affaan-m/ECC), MIT license. ECC v2 observes sessions
through Claude Code hooks and stores instincts in a homunculus directory;
SanRemes has no hook runtime and no homunculus store, so the instinct
model is adapted here to SanRemes's memory system: lessons are proposed
at the end of a session and written to memory or `AGENTS.md` when the
person approves them. The wording is SanRemes's own. (ECC's v1 skill is
deprecated upstream and is not adapted.)

## When to use

- Capturing lessons from a session that just ended.
- Reviewing what has been learned, and what is stale.
- Promoting a lesson that proved out into a full skill.
- The person asks what the work taught, or what to remember next time.

## What a lesson is

One atomic behaviour, stated so it can be followed without the session:

- **Rule** — one sentence, imperative. "Run the build alone and check
  its exit code before pushing."
- **Evidence** — what happened, with a file or a command. One line.
- **Confidence** — low, medium, or high. A lesson seen once is low. A
  lesson that saved a second session from the same mistake is high.
- **Scope** — this project, or everywhere. A project convention stays in
  the project; a universal rule ("never invent a price") can travel.

A lesson without evidence is a hunch. It is recorded as a hunch, with low
confidence, or not at all.

## How it works

### 1. Observe the session

At the end of a session, look back for:

- A mistake made twice, or a mistake that cost real time.
- A workaround that worked and deserves to be the default.
- A rule that was followed and paid off.
- A surprise about a tool, a service, or the repo that changes how the
  next session should start.

### 2. Write the lesson down, provisionally

Draft each lesson in the shape above. Do not write it into memory or
`AGENTS.md` yet. A draft is cheap; a wrong durable rule is expensive,
because every later session follows it.

### 3. The person approves

Show the drafts and let the person keep, change, or drop each one. A
lesson the person did not approve is not a lesson — it is a note in the
session, and it stays there.

### 4. Store it where it belongs

- **A project lesson** (a tool quirk, a repo rule, a workflow that
  worked) goes to `AGENTS.md`: "Add an entry whenever you work something
  out worth keeping." One entry, short, accurate.
- **A fact about the person** (a preference, a decision, a standing ask)
  goes to memory, through the memory system.
- **A lesson that keeps proving out** (high confidence, used across
  sessions) is promoted into a skill: a `skills/<id>/` directory with a
  `SKILL.md` and a `manifest.json`, following the skill format, and a
  test that proves it loads.

### 5. Prune

A lesson that later sessions contradict is not defended — it is corrected
or removed, with the new evidence noted. Stale lessons are worse than no
lessons, because they are followed with confidence.

## Rules

- Never learn from a single success. One good outcome is luck until it
  repeats.
- Never store a secret, a credential, or a person's private data as a
  lesson. Memory holds facts, not secrets.
- Never invent a lesson the session did not produce. "We should always
  do X" needs the session where X saved the day.
- A lesson about the person is theirs to correct. If they say it is
  wrong, it is wrong.
