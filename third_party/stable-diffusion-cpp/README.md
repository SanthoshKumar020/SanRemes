# stable-diffusion.cpp (leejet/stable-diffusion.cpp) — attribution

Source: https://github.com/leejet/stable-diffusion.cpp — MIT License
(verified 2026-11-29, 8,155 stars). The full license text lives upstream;
no stable-diffusion.cpp code is copied into this repo.

stable-diffusion.cpp is diffusion-model inference in pure C/C++ (ggml):
text-to-image and image-to-image for SD 1.x/2.x, SDXL, SD 3.5, FLUX,
Qwen-Image, Z-Image and more, on CPU (AVX/AVX2/AVX512), CUDA, Vulkan,
Metal, OpenCL and SYCL, loading .ckpt/.safetensors/.gguf weights, with a
CLI, a library and an embedded web UI.

## What SanRemes uses

SanRemes drives the prebuilt `sd-cli` binary as a subprocess
(`server/image/sdcpp.ts`): model, prompt, steps, size, seed, guidance,
threads, output file. The binary is never bundled with the app and never
installed by this code — it comes from the project's releases, or from a
path the person sets. Model weights are never bundled either; they download
on demand from Hugging Face, only with the person's yes.

## What was verified live

On 2026-11-29, sd-cli release `master-1031-c6dfa9d` (Ubuntu 24.04 asset)
generated a real 512x512 image on a GPU-less VM in 47.2 seconds with the
SDXS GGUF model. The current latest Linux CPU asset targets Ubuntu 26.04
and needs glibc 2.43 — it does not run on Ubuntu 24.04 (glibc 2.39), so
pin a compatible build. The full write-up is in
`~/workspace/sd-image-test/TEST_REPORT.md` (outside this repo).
