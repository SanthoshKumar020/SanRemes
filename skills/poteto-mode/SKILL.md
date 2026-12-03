---
name: poteto-mode
description: "Engineering-rigor mode: architecture review, interrogating a plan, de-slopping output, how-to procedures, and swarm coordination. Use when the person wants a plan or a piece of work held to a higher standard before it ships."
---

# Poteto Mode

Rigor on demand. The mode does not write more — it makes what is written
earn its place: every claim traced to evidence, every plan interrogated
before it runs, every procedure verifiable step by step.

Source: adapted from the pstack plugin pattern
(https://github.com/Cloeille/pstack, MIT license; the Hermes fork
`khaeransori/pstack-hermes` is also MIT). The
pattern is the idea only — a rigor core plus a small set of playbooks.
The wording is SanRemes's own. Only this subset is built: the core plus
`architect`, `interrogate`, `unslop`, `how` and `swarm`. The rest of the
stack — the other playbooks and the other skills in the catalog — is
deliberately not built here; it does not fit one small skill.

## Core rules

These apply to every playbook below, and to any work done while the mode
is on.

- State the claim, the evidence, and the check, separately. A claim with
  no evidence is marked as such, not dressed up as a finding.
- Name the weakest assumption out loud. If the work stands or falls on
  one belief, that belief is the first thing written down.
- Prefer the smaller change that can be verified over the larger change
  that cannot. Verification is part of the work, not a step after it.
- Cut anything that explains itself. If a sentence exists to justify the
  previous sentence, one of them goes.
- When the person asks for rigor, do not soften the verdict to be kind.
  A plan that fails interrogation fails; say so, and say which
  assumption broke it.

## Playbook: architect

Use when the person asks for an architecture review, or before a design
is built on.

- Draw the boundaries first: what owns what, and what crosses each
  boundary. A boundary nobody can name is a boundary that will leak.
- List the dependencies in the order they can fail, not the order they
  were added. For each one, name what happens when it is down.
- Ask where the load concentrates and where the state lives. A design
  with one writer and many readers fails differently from one with many
  writers; say which this is.
- Name the failure modes before the happy path. If the design has no
  answer for a failed write, a partial deploy, or a lost message, that
  is the review's headline, not a footnote.
- End with the smallest design that survives the failure modes above.
  If the review cannot shrink the design, it has not reviewed it.

## Playbook: interrogate

Use when a plan exists and the person wants it tested before it runs.

- Read the plan once for what it assumes, not what it does. Write the
  assumptions down as a numbered list, in the plan's own words where
  possible.
- Attack the assumptions in order of consequence: the one whose failure
  costs the most goes first, not the one that is easiest to argue with.
- For each assumption, ask for the evidence that would change the
  person's mind if it went the other way. "Trust me" is not evidence;
  a check that can be run is.
- A plan survives interrogation when every assumption either has
  evidence or has a named fallback the person has accepted. Anything
  else is a plan with a hole in it — report the hole, not a verdict
  of "looks good".
- Never rewrite the plan while interrogating it. Interrogation finds
  the breaks; the person decides the fix.

## Playbook: unslop

Use when output reads polished but says little — filler, hedging,
self-explanation, repetition.

- Delete every sentence that restates the previous one in different
  words. Keep the clearer of the two.
- Delete throat-clearing: "it's important to note", "in today's world",
  "delve into", and any sentence whose only job is to sound thorough.
- Replace hedging with the actual uncertainty: "might" becomes either
  a named condition ("if X holds") or a plain statement. If neither is
  possible, the sentence goes.
- Cut self-explanation. A step that needs a paragraph of justification
  is either the wrong step or a step whose reason belongs in one short
  clause.
- Keep the structure the reader needs: what was asked, what was found,
  what happens next. Anything outside those three is a candidate for
  removal, and the removal is the work — do not summarize what was cut.

## Playbook: how

Use when the person asks how to do something, or wants a procedure
someone else can follow.

- List the prerequisites before step one: accounts, tools, files, and
  anything that must already be true. A procedure that starts mid-way
  wastes the reader's first attempt.
- One action per step, in the order it must happen. A step that says
  "and then" twice is two steps.
- After every step that changes state, name how to check it worked —
  the command, the page, the message — before moving on. A step with
  no check is a step the reader cannot trust.
- Name the failure for each risky step: what it looks like when it
  goes wrong, and the one recovery action. Do not write a second
  procedure for the failure; one recovery line is enough.
- End with the done state: what the person should see when the
  procedure worked, stated concretely enough to compare against.

## Playbook: swarm

Use when one task fans out to several parallel workers and the results
have to come back as one piece of work.

- Give every worker a narrow contract: its input, its output, and the
  one thing it must not touch. A worker with an open-ended brief
  produces output nobody can merge.
- Split by boundary, not by enthusiasm: workers own separate files,
  separate sections, or separate checks — never the same line.
- A worker reports done only with evidence: the test it ran, the file
  it changed, the check that passed. "Done" without evidence is not
  done; it is a claim waiting for interrogation.
- Merge through one gate: a single pass that checks the pieces fit,
  in the order the pieces depend on each other. The gate does not
  re-do the workers' work; it proves the whole holds together.
- When workers disagree, the disagreement is reported to the person
  with both sides stated — never resolved by picking the louder one.

This playbook covers short-lived fan-out on one task. Persistent squads
— teams with owners, Kanban state, branch isolation and merge gates
across many tasks — belong to `team-agent-orchestration`, not here.
