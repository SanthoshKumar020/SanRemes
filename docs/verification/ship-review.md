# Ship review

A Staff-Engineer-grade review of a finished change, by two different reviewers, ending in an evidence-carrying report. The skill is `skills/ship-review/`; the report shape, validator and Markdown renderer live in `shared/verification-report.ts`.

## What it is

1. A first pass that reads the code the change touches — callers of every changed function, the functions it calls, the tests — not just the diff, in the order bugs, risk, scale, untested risky logic, slow, lean.
2. A second pass by a different bot or model, working blind until its own findings are written down, then reconciled with the first pass (see `skills/ship-review/references/second-reviewer.md`).
3. An evidence-carrying report: `verify/reports/<slug>.json` plus the same report as `verify/reports/<slug>.md`, both git-tracked, rendered from one object so they always agree. Every finding carries the fixture, command, result and output excerpt behind it; a `pass` verdict requires every must finding fixed or deferred with a reason, two reviewers on different models, and every verification run green. After a fix, the checks are re-run in an isolated fixture before the verdict changes. A finding marked fixed must have a failing run on record and a green re-run — the planted-bug rule borrowed from verified-build.

## When to use it

Use ship review when a change is ready to merge and the cost of shipping a bug is real: logic that handles money, permissions, state or data, a refactor that touches shared code, or any change the author cannot fully prove alone.

## Ship review vs ponytail-review vs verified-build

| | ponytail-review | ship-review | verified-build |
|---|---|---|---|
| What it reviews | The diff, one pass | The change plus its callers and callees | The build, as it is built |
| Reviewers | One | Two, different models | A different bot per round |
| Evidence left behind | Findings in chat | `verify/reports/<slug>.json` + `.md` | `verify/ledger.tsv` + finish gate |
| Re-verification after fixes | No | Yes, re-run then change the verdict | Yes, ledger rows go stale |

`ponytail-review` stays the fast path for a quick look at a small diff. `verified-build` stays the pipeline for building something that has to ship, with properties, a ledger and a finish gate. Ship review is the gate between "built" and "merged": it reviews a finished change and leaves a report that can be re-run.

## Report location and format

Reports live per project under `verify/reports/<slug>.json` and `verify/reports/<slug>.md`, alongside the verified-build ledger `verify/ledger.tsv`, which they complement and never replace — a report may reference ledger rows in `ledgerRefs`. The full field list, rendering rule, verdict rule and re-verification loop are in `skills/ship-review/references/report-format.md`.

## Verification

Verification follows the repo rule: isolated fixtures only, never the user's live app or data. The report validator (`validateVerificationReport` in `shared/verification-report.ts`) refuses a `pass` verdict it cannot prove — read what it names and fix the cause, never the check.

No map entry for this page exists in `docs/verification/README.md`: the map rule there adds an entry only after the shared control surface (`pnpm control:sanremes`) can really drive the thing being verified, and ship review is a review procedure, not a drivable surface. Add one only when that changes.
