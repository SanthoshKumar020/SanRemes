# Hugging Face Diffusers (huggingface/diffusers) — attribution

Source: https://github.com/huggingface/diffusers — Apache-2.0 (verified
2026-11-29, ~35,000 stars, v0.43.0). The full license text lives upstream;
no Diffusers code is copied into this repo.

Diffusers is the reference Python library for diffusion models:
`DiffusionPipeline.from_pretrained(...)` is the cleanest inference entry
point in the whole image space, covering text-to-image, image-to-image,
inpainting, ControlNet, IP-Adapter and InstructPix2Pix. The code is
Apache-2.0; the weights are not — each checkpoint carries its own licence,
and SanRemes only offers permissively licensed defaults (see
`server/image/models.ts`).

## What SanRemes uses

SanRemes drives Diffusers through a small sidecar script,
`server/image/diffusers-run.py`, run by the local Python with torch
installed (`server/image/diffusers.ts`). Nothing here installs Python,
torch or diffusers, and a missing piece is reported in plain words. The
backend is GPU-only: it refuses without an NVIDIA card with at least 8 GB
of VRAM. It has never been run live on a GPU — no GPU exists on the build
VM — so the runner is verified by its argument construction and by code
review only, and the doc says so.
