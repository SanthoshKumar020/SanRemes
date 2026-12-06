---
name: repo-review-triage
description: "Triage a repo review into already-fixed, fix-on-branch, and needs-decision items, fix the fixable on an isolated worktree, and report decisions owed as numbered picks. Use when the user asks for a repo review, a triage, or to work through review findings."
license: Apache-2.0
compatibility: git + gh CLI; Node.js; a repo checkout per coordinator
cost-tier: low
---

# Repo Review Triage

Work through a repo review: dedupe against what is already fixed,
fix the fixable on an isolated branch, and report what still needs
the user's call. Two lists must never be merged: what shipped, and
what still needs a decision.

## When to use it, and when not to

Use it when the user asks for a repo review, a triage, or to work
through review findings. Do not use it for a quick look at a small
diff — that is the single-pass review skill. Do not use it to decide
what goes in a release — that is the release skill.

## 1. Intake: read the review, dedupe against already-fixed

Read every review item. For each one, state the version it was fixed
in when it is already fixed — an item with no version is not
"already fixed", it is unverified. Keep the triage ledger in
`references/triage-format.md`: one row per item, status
`fixed`, `fix-on-branch`, or `needs-decision`. Run
`scripts/triage-count.py <ledger>` after every edit: fixed plus open
plus decisions must equal the total, or the ledger is wrong.

## 2. Triage into three buckets

- Already fixed: fixed in a named version, with the evidence.
- Fix on branch: fixable now; each gets a small temp commit on the
  fix branch.
- Needs decision: frame the decision as a numbered pick in the user's
  words, with the options and the cost of each. Never decide for the
  user, and never silently drop a decision item.

## 3. Branch and worktree per coordinator

Fix on a branch named for the review (`review-<date>-fixes`), in one
worktree per coordinator (see `references/worktree-rules.md`):
multiple coordinators sharing one checkout race on branch switches
and commits. Never use `git stash` across worktrees — it is
repo-global and cross-contaminates; use temp commits instead. One edit
per file per message: two batched edits to the same file once truncated
a file from 14,888 lines to 5,141.

## 4. Fix in small temp commits

One item per temp commit, smallest change first. Respect the repo's
line caps: run `scripts/cap-check.py` for the capped file before
committing a change that touches it. Do not chase pre-existing
failures — list them as known, not as this run's work.

## 5. Verify

Focused vitest runs only (a full test run never finishes on this VM).
Typecheck one project at a time with a raised heap; if the full
typecheck OOMs, run the server project and record that the renderer
check is CI-verified. Lint with `oxlint --deny-warnings`. A `pass`
needs every check green and the cap check green.

## 6. Report with the two lists

Report what shipped (items fixed, with the branch and the verification
runs) separately from what still needs the user's call (numbered picks,
unchanged from the triage). Use
`assets/triage-report-template.md`. Never merge the two lists, and
never present a decision item as fixed.
