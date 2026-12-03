# Ship-review planted-bug fixture

A small fixture codebase with six planted bugs of different kinds, plus one
clean control file, for measuring the `ship-review` skill.

- `src/` — the code under review. No bug markers in the code.
- `BUGS.md` / `BUGS.json` — the registry: file, lines, kind, and what a
  correct review must flag. The live keyword per bug is in `BUGS.json`.

## Run it (mock — measures the harness, not the model)

```sh
node --experimental-strip-types evals/runners/run-skill-bench.ts --fixture ship-review-planted-bugs --replicates 2
```

## Run it (live — measures the model; NOT MEASURED yet)

```sh
SANREMES_EVAL_LIVE=1 SANREMES_EVAL_LIVE_CONFIG=/path/to/instance.json \
  pnpm eval --live --scenario live-ship-review-planted-bugs
```

Detection rate = planted bugs flagged / 6. The bar is >= 60% (at least 4
of 6) against a plain-read baseline run of the same prompt without the
skill installed. See `docs/gstack-pack-delete-what-loses.md`.
