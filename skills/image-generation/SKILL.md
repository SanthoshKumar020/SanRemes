---
name: image-generation
description: "Generate an image from a text prompt with the local image engines — stable-diffusion.cpp, the FastSD CPU recipe, or Diffusers on a GPU machine. No keys, no uploads, no paid service. Use when the person asks for an image, a picture, art, or an illustration."
---

# Image Generation

Generate an image from a text prompt on this machine, with the local image
engines. Everything runs locally: no key, no upload, no paid service. The
workflow is always probe, then ask about the model, then generate, then
verify — never generate blind, and never report success without checking the
written file.

Sources: stable-diffusion.cpp (https://github.com/leejet/stable-diffusion.cpp),
MIT; FastSD CPU (https://github.com/rupeshs/fastsdcpu), MIT; Hugging Face
Diffusers (https://github.com/huggingface/diffusers), Apache-2.0. The
architecture, licences and hardware gates are in
`docs/image-generation-local.md`.

## What it needs

- An image engine on the machine. Check `GET /api/admin/image` first: it
  reports the hardware, each engine's readiness, and the engine auto mode
  would pick. If no engine is available, say so in plain words and say what
  to install — there is no cloud fallback.
- A downloaded model. Models live under the model dir and never download
  without the person's yes. If the model is missing, the generate route
  answers 409 with the model, its licence and its download link: show that
  to the person and ask before sending the same request with
  `"download": true`.
- A prompt under 2000 characters.

## When to use this skill

- The person asks for an image, a picture, art, an illustration, a poster,
  a logo sketch, or a scene from a prompt.
- A single image from a prompt, rather than a video (`motion-graphics`
  skill) or an edit of an existing file.

Do not use it for upscaling, training, or editing an existing image — none
of those are built.

## The workflow

1. **Probe.** Read `GET /api/admin/image`. Quote the selected engine and
   the model back when the person decides. On a CPU-only machine the engine
   is stable-diffusion.cpp and the model is SDXS-512: one step, 512x512,
   draft quality, tens of seconds per image. Say that plainly before
   generating — do not promise SDXL or FLUX quality on a machine with no GPU.
2. **Ask about the model.** The default model is the fastest honest one for
   the hardware. If the person names another model from the status list,
   use it; if it is a GPU model on a CPU-only machine, refuse it in plain
   words and offer the CPU models instead.
3. **Generate.** `POST /api/admin/image/generate` with the prompt, model,
   size and steps from `server/image/image.ts` (`generateImage`). Never
   hand-write engine commands when the module exists. A 409 means the model
   is not downloaded: ask first, then retry with `"download": true`.
4. **Verify.** Check the written PNG exists and read its actual width and
   height before reporting success. A command that exits zero but writes no
   file is a failure. Report the engine, the model, the size, the steps and
   the time it took.

## Rules

- Never download a model without the person's yes. Never bundle a model
  into the app or the installer.
- Never offer a non-commercial model as a default: no FLUX.1 [dev], no SD
  3.5, no Sana, no DeepFloyd IF, no Qwen-Image 2.1. The defaults in
  `server/image/models.ts` are the only ones to offer unprompted.
- Never accept an engine command or a model URL from the caller: build
  requests from the typed options only. A path is a path, never shell text.
- On a CPU-only machine, keep generations at 512x512 and 1–4 steps. A
  20-step full model on CPU is minutes per image and will likely time out;
  say so before trying.
