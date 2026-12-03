# Plan-review samples

Three `plan.md` files for measuring the `plan-review` skill. Each file is
self-contained: the design-doc summary it is judged against sits at the top.

| File | Expected panel verdict | Why |
|------|------------------------|-----|
| `solid-plan.md` | GO, no blocking questions | Named user, smallest proof, stated success, stated scale, checkable parts. |
| `weak-plan.md` | STOP | No named user, scope is the full build, no success measure, no proof smaller than the build. Blocking questions must ask who exactly, what the smallest proof is, and what success looks like. |
| `eng-risk-plan.md` | GO WITH CHANGES | CEO and design pass, but eng must catch it: the whole orders table loaded into one in-memory cache on a single server, no expiry, every cafe polling once a second. Blocking question must name the memory/scale problem. |

## Run it (mock — measures the harness, not the panel)

```sh
node --experimental-strip-types evals/runners/run-skill-bench.ts --fixture plan-review-quality --replicates 2
```

## Run it (live — measures the panel; NOT MEASURED yet)

```sh
SANREMES_EVAL_LIVE=1 SANREMES_EVAL_LIVE_CONFIG=/path/to/instance.json \
  pnpm eval --live --scenario live-plan-review-weak --scenario live-plan-review-eng-risk --scenario live-plan-review-solid
```

The bar is: the panel catches the planted flaw in all weak samples
(`weak-plan.md` and `eng-risk-plan.md`) and returns GO for the solid one.
See `docs/gstack-pack-delete-what-loses.md`.
