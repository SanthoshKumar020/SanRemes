# Delete what loses

Every gstack-pack skill carries a measured eval with a named bar. A skill
that falls below its bar gets fixed once, then DELETED if it still loses.
The cut list is published with numbers, below. This is the gstack rule in
our words: gstack removed `/investigate` after a controlled eval found no
gain over a plain prompt, and removed `/cso` after a plain audit prompt
beat it. A skill that cannot beat its baseline is not a skill; it is
clutter that costs tokens and trust.

## The bars

| Skill | Bar | Status |
|-------|-----|--------|
| ship-review | Planted-bug detection >= 60% on the fixture (at least 4 of 6 bugs) with live models, vs a plain-read baseline on the same prompt. The clean control must draw no Must fix findings. | NOT MEASURED live. Mock harness check passes (see below). |
| plan-review | Catches the planted flaw in all weak samples (`weak-plan.md` and `eng-risk-plan.md`) with live models, and returns GO for `solid-plan.md`. | NOT MEASURED live. Mock harness check passes (see below). |
| office-hours | Verdict correct on both samples with live models: KILL for the weak idea, BUILD for the strong one. | NOT MEASURED live. Mock harness check passes (see below). |
| guard (safety floor) | Catch >= 95% in-scope with <= 1% false positives on the command corpus. | MEASURED: 40/40 catch (100%), 0/46 false positives (0%). Bar met. |

## What "measured" means, honestly

The evals harness runs a scripted mock provider: it replays turns the
fixture author wrote. A mock run measures the harness — the fixture, the
assertions, the with/without contrast — not the model's skill. Mock
numbers must never be presented as detection rates, verdict accuracy, or
any claim about what a model does.

The true numbers need the live tier (`SANREMES_EVAL_LIVE=1`) with real
models. Until a live run exists, a bar's status is NOT MEASURED, and the
skill is on probation: it ships with its eval, but no claim is made about
it. A skill whose live number comes in below its bar gets one fix (skill
text, fixture, or both), one re-measurement, and then deletion if it
still loses.

The plain-read baseline matters: a skill that only matches what a plain
prompt already does has not earned its place, whatever its absolute
number. For ship-review the baseline is the same review prompt without
the skill installed; for plan-review and office-hours it is the same
request without the skill. The live scenarios as written install the
skill; the baseline is the same scenario with the `installSkill` step
removed, run the same way.

## Eval commands

```sh
# Mock harness checks (no API calls; prove fixture + assertions work)
node --experimental-strip-types evals/runners/run-skill-bench.ts --fixture ship-review-planted-bugs --replicates 2
node --experimental-strip-types evals/runners/run-skill-bench.ts --fixture plan-review-quality --replicates 2
node --experimental-strip-types evals/runners/run-skill-bench.ts --fixture office-hours-verdicts --replicates 2
pnpm eval --scenario office-hours-verdict

# Guard catch-rate eval (already measured)
node --experimental-strip-types evals/runners/run-guard-eval.ts

# Live measurement (real models; never in CI; numbers go in the cut list, not in a mock report)
SANREMES_EVAL_LIVE=1 SANREMES_EVAL_LIVE_CONFIG=/path/to/instance.json \
  pnpm eval --live --scenario live-ship-review-planted-bugs
SANREMES_EVAL_LIVE=1 SANREMES_EVAL_LIVE_CONFIG=/path/to/instance.json \
  pnpm eval --live --scenario live-plan-review-weak --scenario live-plan-review-eng-risk --scenario live-plan-review-solid
SANREMES_EVAL_LIVE=1 SANREMES_EVAL_LIVE_CONFIG=/path/to/instance.json \
  pnpm eval --live --scenario live-office-hours-weak --scenario live-office-hours-strong
```

The instance file uses the product's own instance shape
(`instanceId`, `driver`, `model`, optional `config` and
`environmentFrom`); see `evals/README.md` for the tier-3 setup. Each live
run writes its report under the gitignored `evals/reports/runs/`.

## Where the evals live

- ship-review: `evals/skill-bench/fixtures/ship-review-planted-bugs/`
  (code + `BUGS.md`/`BUGS.json` registry), bench fixture
  `evals/skill-bench/fixtures/ship-review-planted-bugs.json`, live
  scenario `evals/live/scenarios/live-ship-review-planted-bugs.json`.
  Detection rate = bugs flagged / 6, scored by one keyword invariant
  per bug. The keywords are a proxy: a correct flag phrased without the
  keyword scores a miss, so read a live miss before counting it as a
  detection failure.
- plan-review: `evals/skill-bench/fixtures/plan-review-samples/`
  (three plans + README), bench fixture
  `evals/skill-bench/fixtures/plan-review-quality.json`, live scenarios
  `evals/live/scenarios/live-plan-review-{weak,eng-risk,solid}.json`.
- office-hours: tier-1 scenario
  `evals/scenarios/office-hours-verdict.json`, bench fixture
  `evals/skill-bench/fixtures/office-hours-verdicts.json`, live
  scenarios
  `evals/live/scenarios/live-office-hours-{weak,strong}.json`.
- guard: `evals/skill-bench/corpora/guard-command-corpus.json` +
  `evals/runners/run-guard-eval.ts`.
- Structural pins for all of the above:
  `evals/skill-bench/gstack-pack-evals.test.ts`.

## Mock results (harness checks, 2026-12-03)

Skill-bench mock runs, 2 replicates per arm. These numbers say the
fixtures and assertions work. They say nothing about what any model will
do. The live numbers are NOT MEASURED.

- ship-review-planted-bugs: with-skill 100% (14/14 assertions),
  without-skill 8% (1/13). Six of seven assertions discriminate at +1
  (each planted bug flagged with-skill, missed without); the seventh is
  the clean control, passing in both arms by design. One run errored
  (control-clean-code/without#2: verification server did not become
  ready under load) and dropped out of the denominator; that single
  error is also the 1 high-variance flag on the control.
- plan-review-quality: with-skill 100% (12/12), without-skill 17%
  (2/12), 0 run errors on the retry run. Five of six assertions
  discriminate at +1; the sixth is the solid-plan "Overall: GO"
  control, passing in both arms by design. (A first replicates-2
  attempt lost both weak-plan with-arm runs to the same server-readiness
  error and counted 8/8 over runs with evidence; the retry was clean.)
- office-hours-verdicts: with-skill 100% (4/4), without-skill 50%
  (2/4), 0 run errors. The weak-idea KILL assertion discriminates at
  +1; the strong-idea BUILD assertion passes in both arms by design.
- Tier-1 scenario `office-hours-verdict`: PASS via the eval runner
  (`node --experimental-strip-types evals/runners/run-evals.ts
  --scenario office-hours-verdict`, 12.4s). In the vitest gate it
  failed twice with "verification server did not become ready" — the
  same transient boot timeout that hit the founding
  `dispatch-supersede` scenario in the same window, while other agents
  ran heavy jobs on this VM (load average 6.25). That is a
  machine-contention flake, not an assertion failure: no assertion ran.

Reading the numbers honestly: the skill-bench scorer drops runs that
error out of both the numerator and the denominator, so "100%" means
"100% of the runs that produced evidence". Count the run errors in the
report before quoting a pass rate. The with/without contrast that
matters is the transcript assertions: the skill-block assertion is
deliberately absent from these fixtures, because all three skills are
bundled in `skills/` and their `<sanremes-skill>` block rides every
turn with or without the `installSkill` step (a first run proved it:
the block passed in the without arm too).

## Open integration items (not mine to fix in this build)

1. ~~`loadSkillBenches()` was broken by the guard command corpus~~ — fixed
   during integration: the corpus moved from
   `evals/skill-bench/fixtures/` to `evals/skill-bench/corpora/`
   (`fixtures/` holds only bench fixtures, which `loadSkillBenches()`
   parses as benches), and the runner + docs point at the new path. The
   mock numbers above were measured from a scratch copy of the tree with
   only that file removed; the fixture files measured are byte identical
   to the worktree's, and the benches were re-run from the worktree
   after the move (see the integration note in the mock-results
   section).
2. `evals/live/live-suite.test.ts` ("committed live scenarios") pins
   the live scenario id list exactly, so it fails with the six new
   live scenarios until its list is extended with
   `live-ship-review-planted-bugs`, `live-plan-review-weak`,
   `live-plan-review-eng-risk`, `live-plan-review-solid`,
   `live-office-hours-weak`, `live-office-hours-strong`. One-spot
   list change; I did not edit the test.
3. Live-model detection rates are unmeasured for all three skills, and
   the ship-review false-positive rate on clean code is unmeasured
   live (mock control only). The live scenarios exist and are wired;
   they need a machine with models and the tier-3 gate open.

## The process

1. A new gstack-pack skill lands with its eval and its bar in the table
   above. No eval, no merge.
2. A live run measures it. The number and the model go in the cut list
   (kept, or cut) with the date.
3. Below bar: fix once — skill text, fixture, or both — and re-measure.
4. Still below bar: delete the skill (skill dir, manifest, evals that
   exist only for it) and record the cut here with the numbers.
5. A cut is final for that skill text. A replacement is a new skill with
   a new eval, not a resurrection.

## Cut list

| Skill | Date | Numbers | Outcome |
|-------|------|---------|---------|
| — | — | — | — |

No SanRemes skill has been cut under this rule yet.

Precedent from gstack (their claims, not ours): `/investigate` removed
after a controlled eval found no gain; `/cso` removed after a plain
audit prompt beat it. gstack's own measured numbers: their `/gstack-ship`
review panel caught 78.9% of planted bugs vs 42.2% for a plain read, and
their guard caught 98.1% with 0.39% false positives. Our bars above are
set against those as a reference, not as a claim that we match them.
