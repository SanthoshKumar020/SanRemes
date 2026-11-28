#!/usr/bin/env python3
"""Describe one image with the local SmolVLM2 model (litert-community/SmolVLM2-500M, Apache-2.0).

Contract: prints exactly one JSON object to stdout and nothing else there —
{"ok": true, "text": "..."} on success, {"ok": false, "error": "..."} on
failure — and exits 0 on success, 1 on failure. The runtime's own logs go to
stderr. Greedy decoding (top-k 1, temperature 0) so the same image and prompt
give the same answer.
"""

import argparse
import json
import os
import sys


def fail(message):
    print(json.dumps({"ok": False, "error": str(message)[:500]}), flush=True)
    return 1


def main():
    parser = argparse.ArgumentParser(description="Describe one image with SmolVLM2.")
    parser.add_argument("--model", required=True, help="Path to SmolVLM2-500M.litertlm")
    parser.add_argument("--image", required=True, help="Image file to describe")
    parser.add_argument("--prompt", required=True, help="What to ask about the image")
    parser.add_argument("--max-tokens", type=int, default=128, help="Most tokens to generate")
    args = parser.parse_args()

    if not os.path.isfile(args.model):
        return fail(f"Model file not found: {args.model}")
    if not os.path.isfile(args.image):
        return fail(f"Image file not found: {args.image}")
    if not args.prompt.strip():
        return fail("Prompt is empty.")

    try:
        import litert_lm
    except ImportError:
        return fail("The litert-lm package is not installed for this Python.")

    try:
        engine = litert_lm.Engine(
            args.model,
            backend=litert_lm.Backend.CPU(),
            vision_backend=litert_lm.Backend.CPU(),
        )
        conversation = engine.create_conversation(
            sampler_config=litert_lm.SamplerConfig(top_k=1, temperature=0.0),
        )
        response = conversation.send_message(
            litert_lm.Message.user(
                [
                    litert_lm.Content.ImageFile(os.path.abspath(args.image)),
                    litert_lm.Content.Text(args.prompt),
                ]
            ),
            max_output_tokens=max(1, min(args.max_tokens, 512)),
        )
        text = ""
        for part in response.to_json().get("content", []):
            if part.get("type") == "text":
                text += part.get("text", "")
        text = text.strip()
        if not text:
            return fail("The model gave an empty answer.")
        print(json.dumps({"ok": True, "text": text}), flush=True)
        return 0
    except Exception as error:
        return fail(error)


if __name__ == "__main__":
    sys.exit(main())
