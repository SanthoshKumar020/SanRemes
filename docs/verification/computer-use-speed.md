# Computer-use speed bench

Runs the fixed computer-use task set on offline fixtures and reports wall time split
into agent time vs environment time, plus model cost where available. The harness
follows the cua-speedrun shape (wall time, agent/environment split, cost) without
copying its code: the pattern is reimplemented against SanRemes's own gate, batch
and observation modules.

## Run it

```sh
pnpm bench:computer-use
pnpm bench:computer-use --iterations 10 --driver-ms 20 --out /tmp/cu-bench.json --md /tmp/cu-bench.md
pnpm bench:computer-use --only turn-open-click-type,observe-frames
```

The JSON goes to stdout (and `--out`); the Markdown summary goes to stderr (and
`--md`). The task set and order never change between runs, so two JSON reports
from the same flags are directly comparable.

## What the numbers mean

| Field | Meaning |
| --- | --- |
| `wallMs` | The whole task, per iteration: median, p95, min, max. |
| `agentMs` | Time in the deciding code: gate checks, target grounding, batching. |
| `envMs` | Time in the driver and the observation capture. |
| `describeMs` | The grounding (accessibility-tree lookup) part of agent time. |
| `counts.screenshotsSentToModel` | The cost proxy: each screenshot sent is model input. |
| `modelCostUsd` / `modelTokens` | Null in fixture mode: no model runs. The fields exist for a future live mode. |

Tasks:

- `turn-open-click-type` — one model turn (open, click, type, press, closing
  screenshot) through the real gate and batch.
- `turn-stop-on-error` — the same turn with a failing type: the batch stops and
  still takes the closing screenshot.
- `observe-frames` — the observation dedup fixture from
  `scripts/bench-observation.ts`: 7 frames, duplicates suppressed. No
  agent/environment split: no model decision and no driver runs here.
- `ground-targets` — grounding click, fill, type, select, hover and drag in a
  fixed synthetic accessibility tree. Decision only: environment time is zero.

## The baseline that matters

This VM has no desktop, so its numbers are harness smoke only — they prove the
harness runs and the overhead is measurable, not how fast the app is. The real
baseline must be measured on the Windows laptop, where the same harness exercises
the same code on the real machine:

```sh
git checkout bench-computer-use-speed
pnpm install
pnpm bench:computer-use --iterations 10 --out %USERPROFILE%\sanremes-cu-bench.json --md %USERPROFILE%\sanremes-cu-bench.md
```

Commit the JSON next to the run (or keep the file): a later run with the same
flags, on the same laptop, shows whether a change made computer use faster.

## What this does not measure

- No live desktop, no real driver, no real model. Environment time is simulated:
  the stub driver sleeps `--driver-ms` per call (default 5 ms). Raise it to
  approximate a slower real driver; the agent-side numbers are the real
  measurements either way.
- No cua-driver binary, no Electron desktop, no screenshot pixels: frames are
  short strings, and the synthetic tree stands in for a real accessibility tree.
- A live-desktop mode (real driver + real model, reporting real `modelCostUsd`)
  is future work, not this harness.
