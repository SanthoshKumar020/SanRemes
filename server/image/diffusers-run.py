#!/usr/bin/env python3
"""Diffusers sidecar for SanRemes image generation.

Reads a prompt and a model, writes one PNG, prints one JSON object on
stdout. It never downloads without being told: the model argument is either
a local file (single-file .safetensors, loaded with from_single_file) or a
Hugging Face repo id (a full pipeline, loaded with from_pretrained) that the
caller has already had the person's consent to fetch.

Kinds: sdxs and turbo run one step with an ancestral Euler scheduler and no
guidance; lcm runs its latent-consistency scheduler; sd15 and sdxl keep the
pipeline's own scheduler. The device is CUDA when torch sees one, otherwise
CPU; the caller gates the GPU backend, so CPU here is a fallback, not a
promise of speed.
"""

import argparse
import json
import sys


def fail(reason):
    print(json.dumps({"ok": False, "reason": reason}))
    sys.exit(0)


def main():
    parser = argparse.ArgumentParser(description="SanRemes Diffusers image runner")
    parser.add_argument("--model", required=True, help="local .safetensors file or Hugging Face repo id")
    parser.add_argument("--kind", required=True, choices=["sdxs", "lcm", "turbo", "sd15", "sdxl"])
    parser.add_argument("--prompt", required=True)
    parser.add_argument("--negative-prompt", default="")
    parser.add_argument("--output", required=True)
    parser.add_argument("--steps", type=int, default=4)
    parser.add_argument("--width", type=int, default=512)
    parser.add_argument("--height", type=int, default=512)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--guidance", type=float, default=1.0)
    args = parser.parse_args()

    try:
        import torch
    except ImportError:
        fail("Python has no torch installed, so the Diffusers backend cannot run. Install torch and diffusers for this Python first.")
        return

    try:
        from diffusers import DiffusionPipeline, EulerAncestralDiscreteScheduler, LCMScheduler
    except ImportError:
        fail("Python has no diffusers installed, so the Diffusers backend cannot run. Run: pip install diffusers transformers accelerate")
        return

    device = "cuda" if torch.cuda.is_available() else "cpu"
    dtype = torch.float16 if device == "cuda" else torch.float32

    try:
        if args.model.endswith(".safetensors"):
            pipe = DiffusionPipeline.from_single_file(args.model, torch_dtype=dtype)
        else:
            pipe = DiffusionPipeline.from_pretrained(args.model, torch_dtype=dtype)
    except Exception as exc:  # model missing, gated, or the download failed
        fail("Could not load %s: %s" % (args.model, str(exc)[:300]))
        return

    if args.kind == "lcm":
        pipe.scheduler = LCMScheduler.from_config(pipe.scheduler.config)
    elif args.kind in ("sdxs", "turbo"):
        pipe.scheduler = EulerAncestralDiscreteScheduler.from_config(pipe.scheduler.config)
        args.guidance = 0.0

    pipe = pipe.to(device)
    generator = torch.Generator(device=device).manual_seed(args.seed)

    try:
        result = pipe(
            prompt=args.prompt,
            negative_prompt=args.negative_prompt or None,
            num_inference_steps=args.steps,
            guidance_scale=args.guidance,
            width=args.width,
            height=args.height,
            generator=generator,
        )
    except Exception as exc:
        fail("Generation failed: %s" % str(exc)[:300])
        return

    try:
        result.images[0].save(args.output)
    except Exception as exc:
        fail("Could not write %s: %s" % (args.output, str(exc)[:200]))
        return

    print(json.dumps({"ok": True, "file": args.output, "device": device}))


if __name__ == "__main__":
    main()
