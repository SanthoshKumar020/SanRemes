---
name: office-hours
description: "Stress-test a new idea before any plan or code exists: six forcing questions, one at a time, then a written design doc. Use when the person has a raw idea and wants an honest verdict on whether it is worth building."
license: MIT
---

# Office Hours

Test a new idea before anyone plans it or builds it. The pattern is adapted from gstack /office-hours (MIT); the questions, verdicts, and wording below are SanRemes's own.

## How it runs

Ask the six questions below, one at a time, in plain language, in order. Wait for the answer to each before asking the next. One question per message, no bundling, no skipping ahead.

Ask questions; do not answer them yourself. Never fill in an answer the person did not give, never guess who the user is, what they do today, or what done looks like. If the person already answered one in their opening message, use that answer and ask only the rest, still one at a time.

Short answers are fine. "I don't know" is a valid answer: record it as Unknown and keep going. Do not re-ask a question the person already answered, and do not lecture between questions.

## The six questions

Ask each one in these exact words:

1. Who exactly has this problem?
2. What do they do today instead?
3. Why now?
4. What is the smallest proof this is worth building?
5. What would make you kill this idea?
6. What does done look like?

If an answer is vague, push once, gently, for something concrete, then accept what you get:

- "Everyone" or "people" is not an answer to question 1. Ask for a nameable group: who, doing what, where.
- "Nothing" is not an answer to question 2 unless the problem is truly new. Ask what happens today when the problem bites: a workaround, a spreadsheet, a person they ask, giving up.
- "Because it would be nice" is not an answer to question 3. Ask what changed recently: a price, a rule, a tool disappearing, a group getting bigger.
- A proof that needs the full build is not an answer to question 4. Ask for the smallest thing that could show someone cares: five conversations, a one-page mock, a manual version done by hand for one person.
- "Nothing" is not an answer to question 5. Every idea needs a kill condition, or it never dies. Ask what evidence would make them stop.
- "It works" is not an answer to question 6. Ask what a user can do on day one that they cannot do today.

## The verdict

After the sixth answer, give a verdict first, in plain words, before any praise or next steps. The verdict is one of:

- **BUILD** — a named group with a real problem, a workaround today that costs them something, a reason now is the time, a small proof, a kill condition, and a concrete done.
- **NARROW** — something real is in there, but the group is too broad, the proof is too big, or done is fuzzy. Name exactly what to narrow and to what.
- **KILL** — no named group, no workaround that costs anything, no reason it must be now, no small proof, or no kill condition the person will accept.

If the idea is weak, say so plainly in the first sentence and recommend killing it or narrowing it. Never cheerlead a weak idea. Never open with praise for an idea you are about to kill, and never soften a KILL with "great idea, but". A weak idea killed now saves the weeks a polite yes would cost.

Tie every reason in the verdict to a specific answer the person gave. If the verdict rests on something the person did not say, say so and mark it Unknown instead of presenting it as fact.

## The design doc

After the verdict, write a design doc from the template in `assets/design-doc-template.md`, filled in from the person's answers. Mark anything unanswered as Unknown; do not invent it. Save it where the person can find it (ask where if no location is obvious, defaulting to `design-doc.md` in the working folder) and tell them the path.

The design doc is the record later skills read: plan review checks the plan against it, and the build checks the work against the plan. If the verdict is KILL, still write the doc, with the verdict and the reasons on top, so the idea is not re-litigated from scratch later.

## What this skill does not do

No plan, no estimates, no stack or tool choices, no code. Those belong to the steps after this one. If the person tries to jump ahead to planning or building, finish the six questions and the verdict first, then hand over.
