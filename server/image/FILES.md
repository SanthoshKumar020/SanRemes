# Image generation files

Every file created by this piece. Existing files edited: `server/team-capabilities.ts`
(new `image.change` capability, owner only), `server/routes/admin-enterprise.ts`
(image status/settings/generate/edit routes + the image state in the consolidated
settings read), `scripts/bundle-server.mjs` (copies the Diffusers runner and
the edit runner).
`docs/image-generation.md` (the upstream paid-providers doc) was NOT touched;
the local system's doc is `docs/image-generation-local.md`.

## Server

- `server/image/image.ts` — the seam: `ImageOptions`, `ImageResult`,
  `ImageBackend`, normalization, auto-selection priority, `generateImage`,
  `imageStatus`.
- `server/image/image.test.ts` — tests for the above.
- `server/image/hardware.ts` — CPU count, RAM, NVIDIA GPU via nvidia-smi,
  AVX2 detection, the 8 GB VRAM gate for the GPU backend.
- `server/image/hardware.test.ts` — tests for the above.
- `server/image/models.ts` — the default model registry (every entry checked
  on huggingface.co 2026-11-29), download with checksum verification.
- `server/image/models.test.ts` — tests for the above.
- `server/image/config.ts` — the `image.json` settings store (engine
  override, model dir, sd-cli path, Python path).
- `server/image/config.test.ts` — tests for the above.
- `server/image/sdcpp.ts` — the stable-diffusion.cpp backend: binary
  lookup, status probe, sd-cli argv builder, generation runner.
- `server/image/sdcpp.test.ts` — tests for the above.
- `server/image/fastsdcpu.ts` — the FastSD CPU recipe on the sd.cpp engine:
  the 1-step SDXS preset, the install probe, the RAM/AVX2 fit check.
- `server/image/fastsdcpu.test.ts` — tests for the above.
- `server/image/diffusers.ts` — the Diffusers Python sidecar driver:
  GPU gate, Python/torch/diffusers probe, runner argv builder.
- `server/image/diffusers.test.ts` — tests for the above.
- `server/image/diffusers-run.py` — the sidecar itself: loads a pipeline by
  repo id or single-file path, picks the scheduler by model kind, writes
  one PNG, prints one JSON object.
- `server/image/edit.ts` — the edit seam: `EditOp` steps, validation and
  clamping, the Pillow sidecar driver, the image-folder confinement for
  caller-supplied file names.
- `server/image/edit.test.ts` — tests for the above, including real Pillow
  runs against generated fixtures.
- `server/image/edit-run.py` — the edit sidecar itself: crop, resize,
  rotate, flip, tone adjustments, grayscale, autocontrast and named filter
  presets, one JSON object on stdout.

## Skill

- `skills/image-generation/SKILL.md` — the bot-facing skill: probe, ask
  about the model, generate, verify.
- `skills/image-generation/manifest.json`
- `skills/image-generation/image-generation.test.ts`

## Docs and attribution

- `docs/image-generation-local.md` — architecture, backends, licences,
  hardware gates, install instructions, live-test results.
- `third_party/stable-diffusion-cpp/README.md` — MIT attribution, no code copied.
- `third_party/fastsdcpu/README.md` — MIT attribution, recipe adapted, no code copied.
- `third_party/diffusers/README.md` — Apache-2.0 attribution, no code copied.
- `third_party/photocraft/README.md` — MIT OR Apache-2.0 attribution, editing
  model studied, no code copied.
- `docs/image/photocraft-edit-pipeline.md` — PhotoCraft operation to
  SanRemes implementation, the edit pipeline, what a fuller editor needs next.
- `server/image/FILES.md` — this list.
