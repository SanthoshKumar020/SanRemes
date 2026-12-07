---
name: eval-harness
description: "Eval-driven development: define capability and regression evals before coding, grade with code-based, model-based, rule, or human graders, and track pass@k and pass^k reliability. Use when defining pass/fail criteria for agent tasks, measuring agent reliability, or building regression suites for prompt or agent changes."
---

# Eval Harness

Eval-driven development treats evals as the "unit tests of AI
development": define expected behaviour before implementation, run evals
continuously during development, track regressions with each change.

Source: adapted from ECC's eval-harness skill
(https://github.com/affaan-m/ECC), MIT license. The eval types, grader
types, and pass@k / pass^k metrics are kept; the harness is SanRemes's
own eval runner and focused test runs. The wording is SanRemes's own.

## When to use

- Setting up eval-driven development for AI-assisted workflows.
- Defining pass/fail criteria for a task before it is attempted.
- Measuring agent reliability with pass@k metrics.
- Creating regression test suites for prompt or agent changes.
- Benchmarking across model versions.

## Eval types

### Capability evals

What the work must be able to do. Each one names the behaviour, the
input, and the check that proves it. A capability eval without a check
is a wish.

### Regression evals

What must keep working. Existing tests, quality gates, and safety checks
that the change must not break. A change that passes its capability
evals and breaks a regression eval has failed.

## Grader types

### 1. Code-based grader

A script or test exit code decides. Does the file contain the expected
pattern? Do the tests pass? Does the build succeed? Code-based graders
are the default: they are deterministic, and they do not flatter.

### 2. Model-based grader

A model judges the output against a rubric. Use it where no script can
decide — tone, clarity, completeness. A model-based grade always cites
the output it graded; a grade without evidence is not a grade.

### 3. Human grader

A person decides. Any security- or safety-relevant change is blocked
until a human explicitly approves it — including broader tool
permissions, credential access, and any weakening of existing safety
controls. A human grade is recorded with who gave it and when.

## Metrics

### pass@k

The share of k independent trials that pass. Run each capability eval in
three independent trials before reporting pass@3. A single passing trial
proves the task is passable once, not that it is reliable.

### pass^k

All k trials must pass. Use it for safety-critical paths: run the eval
three independent times with all three passing before reporting pass^3.
One failure in three is a failure of the whole eval.

## Eval workflow

### 1. Define (before coding)

Write the eval definition first:

```text
EVAL DEFINITION: <feature>

Capability evals:
- <behaviour>: <input> -> <check>

Regression evals:
- <existing test or gate that must keep passing>

Success metrics:
- pass@k target, pass^k target for safety-critical paths
```

### 2. Implement

Build the change. The evals do not change mid-implementation to fit what
was built — if an eval is wrong, say so and change it openly, with the
reason recorded.

### 3. Evaluate

Run capability evals, then regression evals, then grade. Record every
trial result in the report — passes and failures alike. A report that
lists only passes is a press release, not an eval report.
