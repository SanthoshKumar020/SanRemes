# Files in server/vision/

- `smolvlm2.ts` — The module. Availability check, `describeImage`, the
  explicit-only `downloadModel`, runner argv building and output parsing.
  The 363 MB model is never bundled and never downloaded implicitly.
- `smolvlm2-run.py` — The Python runner the module spawns: loads the model
  with `litert_lm`, describes one image, prints one JSON object to stdout.
- `smolvlm2.test.ts` — Tests for the availability and fallback paths,
  prompt and command building, and the download failure paths. No live
  inference: the model is never loaded by the tests.
- `WIRING.md` — How the bot calls it, the download-on-demand flow, the
  approval gate, measured timings, and known limits.
- `FILES.md` — This inventory.
