# Image generation (free, local)

One engine interface, three backends, picked by hardware. Everything runs
locally: no key, no upload, no paid service, and no model is ever bundled
with the app or the installer.

This is the free local system. The paid provider system (OpenAI, Grok,
Gemini, OpenRouter, Custom — keys in Settings) is documented separately in
`docs/image-generation.md`; the two do not share code or settings.

## Architecture

- `server/image/image.ts` — the seam: `ImageOptions`, `ImageResult`,
  `ImageBackend`, `normalizeImageOptions`, `generateImage`, `imageStatus`.
  An explicit engine is tried alone; auto mode walks the priority order and
  takes the first backend that is both available and generates.
- `server/image/hardware.ts` — CPU count, RAM, NVIDIA GPU via nvidia-smi,
  AVX2 where the OS exposes it. Only NVIDIA is probed; an AMD or Intel GPU
  reads as absent.
- `server/image/models.ts` — the default model registry. Every entry was
  checked against huggingface.co on 2026-11-29 (repo exists, file exists,
  licence read from the model card). Downloads are HTTPS, to a temp file
  renamed into place; a download whose sha256 does not match (when one is
  pinned) is deleted.
- `server/image/config.ts` — `image.json` (0600) under the data folder: the
  engine override (`auto` by default), the model dir, the sd-cli path, the
  Python path.
- `server/image/sdcpp.ts` — the stable-diffusion.cpp backend.
- `server/image/fastsdcpu.ts` — the FastSD CPU recipe on the sd.cpp engine.
- `server/image/diffusers.ts` + `server/image/diffusers-run.py` — the
  Diffusers Python sidecar (GPU machines only). The runner is copied beside
  the bundled server by `scripts/bundle-server.mjs`.
- `server/routes/admin-enterprise.ts` — `GET /api/admin/image` (status),
  `PUT /api/admin/image` (engine override and paths), `POST
  /api/admin/image/generate` (generate; a missing model answers 409 with the
  model and its download link, and downloads only when the request says
  `"download": true`). The consolidated settings read includes the image
  state. Generation and settings changes need the `image.change`
  capability (owner only).
- `skills/image-generation/` — the bot-facing skill, discovered by
  `loadBundledSkills` like the video skills.

## Backends

| Engine | Id | When it runs | Licence |
|---|---|---|---|
| stable-diffusion.cpp (`sd-cli`) | `sdcpp` | The sd-cli binary is on PATH (or set in settings) and the model is downloaded. The shipped, primary engine. | MIT |
| FastSD CPU recipe | `fastsd-cpu` | Same engine as `sdcpp`, with FastSD CPU's published CPU recipe forced: the 1-step SDXS model at 512x512, guidance 1, all threads. | MIT |
| Diffusers (Python sidecar) | `diffusers` | NVIDIA GPU with at least 8 GB of VRAM, and Python with torch + diffusers. | Apache-2.0 |

Auto selection: a GPU machine leads with Diffusers (best quality, SDXL);
a CPU-only machine leads with `sdcpp`, then `fastsd-cpu`. A CPU-only
machine never gets a GPU backend that would OOM.

### What the FastSD CPU backend is — and is not

FastSD CPU's own app is a monolithic Qt/WebUI Python program, not a
library, and its OpenVINO integration is too big for one build. What this
build implements is its published CPU recipe — the model and quantization
choices (SDXS 1-step, 512x512, guidance 1, the single-file GGUF's bundled
tiny decoder) — run on the sd.cpp engine. When a real FastSD CPU install
is found on PATH, the engine status says so and points at it as the fuller
CPU experience (OpenVINO, Qt GUI, WebUI, REST API).

### What is deliberately not built

No ComfyUI (GPL-3.0 copyleft), no AUTOMATIC1111 / Forge (AGPL, stale),
no upscaler, no image editor, no training UI. No non-commercial model is a
default: no FLUX.1 [dev], no SD 3.5, no Sana, no DeepFloyd IF, no
Qwen-Image 2.1.

## Default models

| Model | Licence | Steps | Size | For |
|---|---|---|---|---|
| SDXS-512 (GGUF Q8) | CreativeML OpenRAIL++-M | 1 | 512x512 | CPU default |
| SDXS-512 DreamShaper | CreativeML OpenRAIL++-M | 1 | 512x512 | CPU, safetensors form |
| LCM DreamShaper v7 | CreativeML OpenRAIL-M | 4 | 512x512 | CPU quality step-up |
| SD-Turbo | Stability AI Community Licence (commercial use under $1M annual revenue) | 1 | 512x512 | CPU |
| Stable Diffusion 1.5 | CreativeML OpenRAIL-M | 20 | 512x512 | CPU only when time does not matter |
| Stable Diffusion XL base | CreativeML OpenRAIL++-M | 20 | 1024x1024 | GPU only |

The SDXS GGUF's sha256 is pinned in the registry (checked 2026-11-29);
the other models have no pinned hash yet — add one only from a download
you have verified, never from memory.

## Installing the engines

- **stable-diffusion.cpp:** download a prebuilt `sd-cli` binary from
  https://github.com/leejet/stable-diffusion.cpp/releases and put it on
  PATH (or set its path in the image settings). Pin a build your OS can
  run: the current latest Linux CPU asset targets Ubuntu 26.04 and needs
  glibc 2.43 — it does not run on Ubuntu 24.04 (glibc 2.39). The
  2026-10-31 Ubuntu 24.04 asset runs there. Windows needs the Visual C++
  redistributable.
- **FastSD CPU (optional, fuller CPU experience):** install from
  https://github.com/rupeshs/fastsdcpu (Python 3.10+, uv). The recipe
  above runs without it.
- **Diffusers (GPU machines):** Python 3.10+ with `pip install torch
  diffusers transformers accelerate`.

## Live test (2026-11-29, this VM, no GPU)

A real 512x512 image was generated on this VM's CPU with the shipped
engine: sd-cli release `master-1031-c6dfa9d`, model
`concedo/sdxs-512-tinySDdistilled-GGUF` (651 MiB), prompt "a red bicycle
leaning against a brick wall, sunny day", 1 step, seed 42 — **47.2 seconds
wall**, output 678,251 bytes, visually a red bicycle against a brick wall.
Model load ~0.4 s, text encoding ~1.9 s, sampling 26.4 s, decode 17.8 s.
No OOM at ~6 GB RAM. The output is at
`~/workspace/sd-image-test/output.png` with the full write-up in
`~/workspace/sd-image-test/TEST_REPORT.md`. The Diffusers GPU backend has
never been run live: no GPU exists on this VM, and no live provider call
has been made.
