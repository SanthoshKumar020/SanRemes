---
name: plan-review
description: "Review a written plan.md with a three-person panel — CEO, design, eng — each giving a GO / GO WITH CHANGES / STOP verdict recorded in the plan. Use when a plan is written, no code exists yet, and the person wants a panel verdict before building."
license: MIT
---

# Plan Review

Read a written plan before any code is written, and run it past a three-person panel. The pattern is adapted from gstack /autoplan + /plan-ceo-review + /plan-eng-review (MIT); the panel, the verdicts, and the wording below are SanRemes's own.

## Before the panel

Read `plan.md` first, in full. Then read the design doc it came from, if one exists (the office-hours output). The panel judges the plan against the design doc, not against its own taste.

Stop here, and say why, if:

- There is no `plan.md` yet. Do not invent one. If there is no design doc either, the idea has not been tested; send the person to office-hours first.
- Code already exists for this plan, or work has already started. This skill is the step before building, not a review of work in progress. A plan written after the code is a description, not a decision, and a panel cannot stop what is already built.

Change no code. Rewrite no part of the plan. The skill's only write is the review section it appends at the end (see below).

## The panel

Three reviewers, in order, each giving a short verdict and its blocking questions. A verdict is one of GO, GO WITH CHANGES, or STOP. A blocking question is a question that must be answered before building starts; an open question that can be answered during the build is not blocking, and must not be listed as one.

### 1. CEO review — Is it worth building?

- Does the plan build what the design doc promised, for the people it named?
- Does it respect the design doc's verdict — including a NARROW, and the kill conditions?
- Is the scope the smallest proof, or has it grown past it? Name anything that can be cut without losing the proof.
- Does the plan say what success looks like, in the design doc's words for done?

Verdict: GO / GO WITH CHANGES / STOP, with blocking questions.

### 2. Design review — Will people get it?

- Can a first-time user tell what this is for and what to do first, from the plan's flow alone?
- Is the flow understandable end to end, or does it assume knowledge the user does not have?
- What is the most confusing step, and what would make it clear?
- Does any step exist because the plan likes it, not because the user needs it?

Verdict: GO / GO WITH CHANGES / STOP, with blocking questions.

### 3. Eng review — Will it hold up?

- What are the real risks: the parts most likely to break, the dependencies that can fail, the data that can go wrong?
- Will it hold up at the scale the plan claims — the number of users, the amount of data, the frequency of use — or does the plan assume a scale it never states?
- Is it testable: can each part of the plan be checked without the whole thing built?
- What is unknown that the plan treats as known? Name the unknowns that need a small spike before building, not a guess during it.

Verdict: GO / GO WITH CHANGES / STOP, with blocking questions.

## Recording the review

Append a review section to `plan.md`. Do not edit anything above it. The section is:

```markdown
## Plan review — <date>

### CEO — <verdict>
- <one line per finding; blocking questions marked [BLOCKING]>

### Design — <verdict>
- <one line per finding; blocking questions marked [BLOCKING]>

### Eng — <verdict>
- <one line per finding; blocking questions marked [BLOCKING]>

Overall: <GO / GO WITH CHANGES / STOP>
Blocking questions:
- <each blocking question, numbered>
```

Overall is STOP if any reviewer says STOP. Otherwise GO WITH CHANGES if any reviewer says GO WITH CHANGES or any blocking question is open. Otherwise GO.

Tell the person the overall verdict, the blocking questions, and that the review is recorded in the plan. A GO WITH CHANGES or STOP is not a failure; it is the panel doing its job.

## What goes to the person

Only genuine taste calls go to the person: tradeoffs where two good answers exist and no document settles them. Everything decidable from the design doc or the plan is decided by the panel, in the review section, without asking. When the panel does ask the person something, say which questions are theirs and which the panel already decided, so the person is not re-asked what the documents already answer.
