# FastSD CPU (rupeshs/fastsdcpu) — attribution

Source: https://github.com/rupeshs/fastsdcpu — MIT License (verified
2026-11-29, 2,223 stars). The full license text lives upstream; no FastSD
CPU code is copied into this repo.

FastSD CPU is a faster version of Stable Diffusion on CPU, built on
Latent Consistency Models and distilled few-step models, with OpenVINO:
Qt desktop GUI, WebUI, CLI and REST API, on Windows, Linux and macOS. Its
own README reports SDXS-512-0.9, 1 step, OpenVINO + TAESD at 0.82 seconds
for a 512x512 image on a Core i7-12700, and a minimum of 2 GB of RAM for
LCM mode — the numbers that make CPU generation plausible at all.

## What SanRemes adapts

SanRemes does not drive FastSD CPU's own Python app: that app is a
monolithic Qt/WebUI program, not a library, and its OpenVINO integration
is too big for one build. What is implemented (`server/image/fastsdcpu.ts`)
is its published CPU recipe — the model and quantization choices: the
1-step SDXS model at 512x512, guidance 1, all threads, the single-file
GGUF's bundled tiny decoder — run on the stable-diffusion.cpp engine.
When a real FastSD CPU install is found on PATH, the engine status says so
and points at the full app (OpenVINO, Qt GUI, WebUI, REST API) as the
fuller CPU experience.
