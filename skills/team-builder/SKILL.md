---
name: team-builder
description: "Compose an ad-hoc team of agents from the available bot templates, run them in parallel on one task, and synthesize agreements and conflicts into one report. Use when composing a team of agents, browsing available personas, or running several specialists in parallel."
---

# Team Builder

Compose an ad-hoc team from the bots available, run them in parallel on
one task, and synthesize what they agree and disagree on into one report.

Source: adapted from ECC's team-builder skill
(https://github.com/affaan-m/ECC), MIT license. ECC discovers personas
through a `claude agents` command and markdown globs; SanRemes's personas
are the Team page's bot templates (agency and ECC sets) and the built-in
ready bots. The wording is SanRemes's own.

## When to use

- You have multiple bot templates and want to pick which ones to use for
  a task.
- You want to compose an ad-hoc team from different domains (for example,
  security + architecture + testing).
- You want to browse what agents are available before deciding.

## How it works

### Step 1 — Browse what is available

List the candidates from the Team page's **Bots** segment: the agency
templates (engineering, design, marketing, personal, product, testing,
security) and the ECC templates (harness, loops, review, planning), plus
the built-in ready bots. Each template carries a name, a title, and a
one-line job — that line is the whole pitch. Do not invent a persona that
is not in the list.

### Step 2 — Pick up to five

Let the person pick, or pick for them and say why. Five is the maximum: a
bigger team produces more report than the person will read. Each pick
needs a distinct job — two bots doing the same job is one bot too many.

### Step 3 — Brief each one narrowly

Each agent gets the same task, but only its own slice, with its own scope:
the files it may touch, the questions it must answer, and what it must
return. A subagent's brief is self-contained — it does not inherit the
conversation, so the brief carries the task, the constraints, and the
facts it needs, and nothing more.

### Step 4 — Run in parallel, then synthesize

Run the agents in parallel and wait for all of them. Then write one
report:

- **Agreements** — what every voice said, with the evidence behind it.
- **Conflicts** — where they disagree, with each side's reason stated
  plainly. A conflict smoothed over in synthesis is a decision made
  without the person.
- **Recommendation** — the synthesis, with the dissent kept visible.
  If a voice changed the recommendation, say so explicitly.

## Rules

- A team is assembled for one task. It disbands when the report is
  delivered; there is no standing team to maintain.
- Parallel agents share nothing but the brief. They do not edit each
  other's files.
- If a pick turns out to be wrong mid-task, say so and replace it — do
  not let a wrong voice keep talking to fill the report.
