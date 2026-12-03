---
name: ship-review
description: "Staff-Engineer review of a change that reads the code it touches, with a second-model reviewer and an evidence-carrying report, when a change is ready for a second pair of eyes before merging"
license: MIT
---

# Ship Review

A Staff-Engineer-grade review of a change, done by two different reviewers, ending in an evidence-carrying report — not a verdict from memory. Change no code except the fixes the review itself agrees on, and only after the report is written.

Source: review-panel pattern adapted from gstack (https://github.com/garrytan/gstack, /review, /gstack-ship); the wording, checks and report format are SanRemes's own.

## When to use it, and when not to

Use it when a change is ready to merge and the cost of shipping a bug is real: logic that handles money, permissions, state or data, a refactor that touches shared code, or any change the author cannot fully prove alone.

Do not use it for a quick look at a small diff — that is `ponytail-review`, the single-pass review that stays the fast path. Do not use it to build the change — that is `verified-build`, whose pipeline already ends in its own review rounds and finish gate. Ship review is the gate between "built" and "merged": it reviews a finished change, with a second model, and leaves a report behind.

## Scope

Review what the user names (uncommitted or staged changes, a branch, a commit, a PR link); nothing named: the uncommitted changes, or the last commit if there are none.

## 1. Read the code the change touches

A diff alone is not the review. Read the callers of every changed function, the functions it calls, the tests that cover it, and the README or docs that state the expected load (one person, or many users and processes). A change can break code it does not touch. In this repo, check the change against `AGENTS.md`, `DESIGN.md` for UI, and `docs/verification/README.md` wherever the change claims a behaviour works.

## 2. First pass

Look for, in this order: bugs (wrong result, crash, missed edge case, a caller broken by the change, a fix in one caller while the shared function stays broken), risk (security holes, data loss), scale (check-then-write races, the same work done by every process, memory that only grows, a query per item, O(n^2) on big input), risky logic without a test, slow code (big = problem, small = suggestion), lean (dead code, a helper the repo already has, stdlib or native instead of custom code or a new dependency, abstractions with one implementation, near-copies to merge, a function doing several unrelated jobs to split, never split by line count).

Every finding needs a concrete case; re-read the lines to confirm it. A shortcut marked with a `shortcut:` (or older `ponytail:`) comment that names its limit is a decision, not a finding. Propose the smallest fix, prefer deleting code, never add layers. No style taste, no vague worries. Very simple English, explain technical terms.

## 3. Second-model pass

The same change is reviewed independently by a different bot or model than the first reviewer — never the author bot reviewing its own work. The full procedure is `references/second-reviewer.md`: the second reviewer works blind, the two passes are reconciled, disagreements get a tie-break re-read of the exact lines, and anything neither reviewer can confirm is recorded as "Not checked", never silently dropped.

A run with only one reviewer, or with the author as its own reviewer, says so in the report (`verified-build solo` mode marks self-review the same way) and cannot reach a `pass` verdict.

## 4. Reconcile

Agreed findings are Must fix at the severity the reviewers agreed. A finding only one reviewer stands behind after the tie-break re-read is recorded with its dissent and its severity, not quietly promoted or dropped. A finding neither reviewer can confirm goes to "Not checked" with the reason it could not be checked.

## 5. The evidence report

Write the report before any fix lands. The format is `references/report-format.md`; the machine-readable shape and validator live in `shared/verification-report.ts`. Reports are stored per project under `verify/reports/<slug>.json` and `verify/reports/<slug>.md` (git-tracked), alongside the verified-build ledger `verify/ledger.tsv`, which they complement and never replace — a report may reference ledger rows, and a ledger row may point at a report.

Every finding carries its evidence: the isolated fixture it was checked against, the exact command, the result, and an excerpt of the output. A finding with no evidence is not a finding; it is an opinion, and it is recorded as "Not checked".

## 6. Re-verify after fixes

After a fix, re-run the checks in an isolated fixture, update the finding's status and evidence, and only then change the verdict. A finding marked `fixed` must have a failing run on record (the check failing before the fix, the planted-bug rule borrowed from `verified-build`) and a green re-run after it. A `pass` verdict requires every `must` finding fixed or deferred with a reason, two reviewers on different models, and every verification run green. The validator in `shared/verification-report.ts` refuses anything less — read what it names and fix the cause, never the check.

## How this differs from ponytail-review

`ponytail-review` is one reviewer, one pass over the diff, no second model, no evidence artifact, no re-verification. Ship review reads the callers and callees the diff does not show, puts a second model on the same change, reconciles the two passes, and leaves a machine-readable report that can be re-run after fixes. Use ponytail-review for a quick single pass; use ship review when the change has to be proven safe to merge.

## Output

Start with 'What this change does:' in two or three sentences and the load you assumed. Then numbered findings grouped Must fix / Should fix / Nice to have; each finding: a bold title with file:lines, then four bullets: What this is, Problem, Fix, If we skip it (one or two short sentences each). End with 'Verdict:', 'Lean: -N lines possible.' when lean findings exist, 'Not checked:' for anything that mattered and could not be checked, and the report path (`verify/reports/<slug>.json` + `.md`). Nothing found: 'Looks good. Ship.' — with the report still written, so the clean verdict has evidence behind it.

## Evidence rules

- Verification follows `docs/verification/README.md`: isolated fixtures only, never the user's live app or data.
- Never invent test results, metrics or review findings. A number with no file behind it is not a number.
- When a check fails, report it as the shortest list of steps in the code's own words and the harm in one sentence. Do not weaken the check to get green.
