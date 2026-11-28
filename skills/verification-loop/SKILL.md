---
name: verification-loop
description: "Run a six-phase verification of completed work — build, type check, lint, tests with coverage, security scan, and diff review — then produce a PASS/FAIL verification report. Use after completing a feature or refactor, before creating a PR, or when quality gates must pass."
---

# Verification Loop

A verification of completed work, in six phases, ending in a PASS/FAIL
report. Verify against isolated fixtures, never against the live app or
the person's live data.

Source: adapted from ECC's verification-loop skill
(https://github.com/affaan-m/ECC), MIT license. The six phases and the
PASS/FAIL report are kept; every command is SanRemes's own, and the
security phase is SanRemes's secret scanner. The wording is SanRemes's
own.

## When to use

- After completing a feature or significant code change.
- Before creating a PR.
- When quality gates must pass.
- After refactoring.

## Verification phases

Run them in order. If a phase fails, stop and fix before continuing.

### Phase 1: Build verification

```bash
npm run build
```

If the build fails, stop and fix before continuing. Check the exit code
directly — never pipe build output through a filter that hides the exit
code.

### Phase 2: Type check

TypeScript projects, one command at a time (a combined typecheck run can
run out of memory on a small machine):

```bash
NODE_OPTIONS=--max-old-space-size=4096 npx tsc -b
NODE_OPTIONS=--max-old-space-size=4096 npx tsc -p tsconfig.server.json
```

Report all type errors. Fix them before continuing.

### Phase 3: Lint check

```bash
npx oxlint --deny-warnings <changed files>
```

Zero warnings. A lint rule that guards correctness is never suppressed;
fix the code.

### Phase 4: Test suite

Run the focused tests for the change, with coverage where the change
warrants it:

```bash
npx vitest run <path-to-the-test-file>
```

Target: 80% minimum coverage on new behaviour. The full suite never
finishes on a small machine — focused runs are the accepted standard.
A test that fails for a reason in another agent's uncommitted tree is
reported as such, with the file path; other agents' files are never
edited to make a test pass.

### Phase 5: Security scan

```bash
pnpm secret-scan
```

Exit 0 means clean or fully allowlisted. Any finding not in the allowlist
stops the change. Check the allowlist entries the change touches: each
one must name a verified fixture with a reason.

### Phase 6: Diff review

```bash
git diff --stat
git diff --cached --name-only
```

Review what actually changed: only the files this work owns, nothing
else. A diff that contains another agent's files, a stray file, or a
generated artifact that should not be committed is a failure of this
phase.

## Target acceptance

All six phases pass. A phase that "mostly passes" does not pass.

## Output format

```markdown
## Verification: [short description]

- Build: PASS / FAIL (evidence)
- Type check: PASS / FAIL (evidence)
- Lint: PASS / FAIL (evidence)
- Tests: PASS / FAIL (which tests, how many)
- Security scan: PASS / FAIL (findings, if any)
- Diff review: PASS / FAIL (files changed)

**Verdict: PASS / FAIL**
```

## Rules

- Never verify a change against the live app or the person's live data.
  Isolated fixtures only.
- Never claim a phase passed when it was skipped. A skipped phase is
  reported as skipped, with the reason.
- A failure in one phase is fixed in that phase's terms: a failing test is
  fixed by fixing the code or the test, never by deleting the test to make
  the suite green.
