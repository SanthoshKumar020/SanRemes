# GEPA skill evolution

GEPA-style reflective evolution for the evaluator-optimizer's prompts and skills,
on top of the evaluator-optimizer + SIM foundation from v0.1.39. It proposes
candidate variants of a prompt, scores each on a small fixed task set, turns the
failures into reflective feedback, and selects the best by observed score. The
method follows the published GEPA paper ("GEPA: Reflective Prompt Evolution Can
Outperform Reinforcement Learning"); the implementation is original, and the
AGPL Phase 4 "Darwinian Evolver" from hermes-agent-self-evolution was not read,
copied, or adapted.

## The loop

One run of `runGepaEvolution` (`server/skill-evolution/gepa.ts`):

1. Score the baseline text on the task set with a deterministic scorer.
2. Each round: the proposer offers up to N candidates (rationale + predicted
   fixes). A deterministic selector picks the one covering the most currently
   failing tasks. That candidate — and only that candidate — is recorded in SIM
   with its predictions **before** evaluation, then evaluated on the whole task
   set, then closed with its observed outcome. Rejected candidates are never
   recorded and never evaluated.
3. The failures become reflective feedback for the next round's proposer.
4. The winner is the best observed score across rounds. When no round beats the
   baseline, the winner is the baseline itself and the run reports no
   improvement. The winner never scores below the baseline.
5. A perfect score stops the loop early.

The population spans rounds, not candidates inside a round: one chosen
candidate per round is the SIM discipline (the paper's "only the chosen
candidate is recorded each round"), so the loop is a reflective hill climb
across generations rather than a within-round tournament.

## SIM recording

Every round opens one attempt under the problem
`GEPA <target>: prompt misses required elements` (identical names fold into the
same problem across rounds), with `what` = the candidate's rationale,
`predicted` = the task ids it was predicted to fix, and `domain` =
`gepa/<target>`. After evaluation the attempt closes with `fixed` (predicted
tasks that now pass), `missed` (predicted tasks that still fail), and
`passed`/`total`. Regressions are recorded the same way as successes.

## Propose / apply split

A run never applies anything. `pnpm gepa-evolve` writes the winner to the
proposal log (`--proposals`, default shape `gepa-proposals.json`) in
`proposed` state and prints its id. Applying is a separate, explicit step:

```
pnpm gepa-evolve --target prompt.txt --sim sim.json --proposals proposals.json --apply GEPA-1
```

Apply guards: the proposal must still be `proposed`; it must target the same
file; and the target file must still match the baseline text the proposal was
built from — if the file changed by hand, apply refuses and the loop must be
re-run. Apply writes a `<target>.gepa-bak` backup first. `--reject GEPA-1`
marks a proposal rejected; rejected and applied proposals can never be applied.

There is no automatic run anywhere in the live turn. The loop is on demand
only, from the CLI.

## Caps

Defaults: 3 rounds, 4 candidates per round. Hard caps enforced in code:
10 rounds, 8 candidates per round, 2000 characters per candidate (over-long
candidates are dropped before selection and listed in the round result). A run
finishes in seconds on the fixture set; the task set is small on purpose.

## The built-in fixture set

`server/skill-evolution/tasks.ts` ships a six-item rubric for an evaluator
prompt (scoring scale, output format, pass threshold, ambiguous-output rule,
evidence requirement, per-criterion judging) with a deterministic scorer
(substring markers) and a deliberately sparse baseline that scores 0/6. The
deterministic reflective proposer (`mutations.ts`) turns each failing task into
one mutation: the sentence that satisfies it. With the defaults the loop
reaches 3/6 in three rounds; with `--rounds 6` it converges to 6/6.

The fixture scorer is a rubric gate, not a judge: it proves the loop works
(propose → evaluate → reflect → select → record). A real deployment should
plug in a stronger scorer (an LLM judge, or the project's own test suite as
the gate) and a stronger proposer through the injected `GepaProposer` /
`GepaScorer` functions — the loop itself is model-agnostic and takes no
dependency on any provider. The deterministic proposer is the default because
it keeps a run local, free, and offline.

## Wiring an LLM proposer

Implement `GepaProposer`: given the baseline, the current best text, the
failing task ids, the reflective feedback, and the rendered SIM, return
candidates with a rationale and predicted fixes. Use the SIM proposer prompt
(`buildProposerPrompt` in `server/sim-memory/prompts.ts`) to render the
prompt, call the configured model (Copilot default, or a local Ollama model),
and parse the reply into candidates. The selector prompt
(`buildSelectorPrompt`) encodes the SIM-aware selection rules the deterministic
selector approximates (prefer candidates citing an existing root cause, reject
directions already tested without new evidence).

## Files

- `server/skill-evolution/gepa.ts` — the loop
- `server/skill-evolution/tasks.ts` — fixture task set + deterministic scorer
- `server/skill-evolution/mutations.ts` — deterministic reflective proposer
- `server/skill-evolution/proposals.ts` — proposal log (propose/apply/reject)
- `server/skill-evolution/cli.ts` — CLI core (arg parsing, run/apply/reject)
- `scripts/gepa-evolve.ts` — thin CLI wrapper (`pnpm gepa-evolve`)
- `docs/gepa-skill-evolution.md` — this page

## Limits

- The deterministic proposer only adds rubric sentences; it cannot rewrite,
  shorten, or genuinely improve prose. Real prompt quality gains need an LLM
  proposer (see above).
- The fixture scorer checks for the presence of required elements, not for
  quality, correctness, or semantic preservation — a candidate can pass the
  rubric while reading awkwardly. The length cap is the only size gate.
- One chosen candidate per round means a round never compares candidates
  head-to-head; the comparison happens across rounds by observed score.
- The CLI evolves the evaluator prompt against the fixture rubric only.
  Evolving a different prompt or skill means calling `runGepaEvolution`
  with a custom task set, scorer, and proposer.
