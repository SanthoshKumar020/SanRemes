#!/usr/bin/env python3
"""Image edit sidecar for SanRemes image generation.

Applies a list of edit steps to one image file and writes the result,
printing one JSON object on stdout. It reads and writes only the files it
is given, never downloads anything, and never touches the network.

Ops (a JSON array, applied in order):
  crop    {"op": "crop", "x", "y", "width", "height"} — clamped to the image
  resize  {"op": "resize", "width", "height"} or {"op": "resize", "scale"}
  rotate  {"op": "rotate", "degrees"} — 90/180/270 are exact transposes
  flip    {"op": "flip", "direction": "horizontal" | "vertical"}
  adjust  {"op": "adjust", "brightness", "contrast", "saturation",
           "sharpness"} — each a factor, 1.0 leaves the image unchanged
  grayscale {"op": "grayscale"}
  autocontrast {"op": "autocontrast", "cutoff": 0} — PhotoCraft's Auto
           Contrast analogue: stretches the histogram, optionally cutting
           a percentage off each end
  filter  {"op": "filter", "name": "warm" | "cool" | "vivid" | "noir" |
           "sepia"} — named presets built from the adjust steps above

The output format follows the output extension: .png, .jpg/.jpeg, .webp.
JPEG drops alpha; the other formats keep it.
"""

import argparse
import json
import sys

MAX_DIMENSION = 4096
MAX_OPS = 20


def fail(reason):
    print(json.dumps({"ok": False, "reason": reason}))
    sys.exit(0)


def clamp(value, low, high):
    return max(low, min(high, value))


def apply_crop(img, op):
    x = int(op["x"])
    y = int(op["y"])
    width = int(op["width"])
    height = int(op["height"])
    x = clamp(x, 0, img.width - 1)
    y = clamp(y, 0, img.height - 1)
    width = clamp(width, 1, img.width - x)
    height = clamp(height, 1, img.height - y)
    return img.crop((x, y, x + width, y + height))


def apply_resize(img, op):
    from PIL import Image

    if "scale" in op:
        scale = float(op["scale"])
        if scale <= 0:
            raise ValueError("resize scale must be above 0")
        width = max(1, round(img.width * scale))
        height = max(1, round(img.height * scale))
    else:
        width = int(op["width"])
        height = int(op["height"])
    if width < 1 or height < 1 or width > MAX_DIMENSION or height > MAX_DIMENSION:
        raise ValueError("resize dimensions must be between 1 and %d" % MAX_DIMENSION)
    return img.resize((width, height), Image.LANCZOS)


def apply_rotate(img, op):
    from PIL import Image

    degrees = float(op["degrees"]) % 360
    if degrees == 90:
        return img.transpose(Image.ROTATE_270)
    if degrees == 180:
        return img.transpose(Image.ROTATE_180)
    if degrees == 270:
        return img.transpose(Image.ROTATE_90)
    return img.rotate(-degrees, expand=True, resample=Image.BICUBIC)


def apply_flip(img, op):
    from PIL import Image

    if op["direction"] == "horizontal":
        return img.transpose(Image.FLIP_LEFT_RIGHT)
    if op["direction"] == "vertical":
        return img.transpose(Image.FLIP_TOP_BOTTOM)
    raise ValueError("flip direction must be horizontal or vertical")


def apply_adjust(img, op):
    from PIL import ImageEnhance

    if "brightness" in op:
        img = ImageEnhance.Brightness(img).enhance(float(op["brightness"]))
    if "contrast" in op:
        img = ImageEnhance.Contrast(img).enhance(float(op["contrast"]))
    if "saturation" in op:
        img = ImageEnhance.Color(img).enhance(float(op["saturation"]))
    if "sharpness" in op:
        img = ImageEnhance.Sharpness(img).enhance(float(op["sharpness"]))
    return img


def apply_filter(img, op):
    from PIL import Image, ImageEnhance, ImageOps

    name = op["name"]
    if name in ("warm", "cool"):
        alpha = img.split()[3] if img.mode == "RGBA" else None
        r, g, b = img.convert("RGB").split()
        if name == "warm":
            r = r.point(lambda v: clamp(int(v * 1.08), 0, 255))
            b = b.point(lambda v: clamp(int(v * 0.92), 0, 255))
        else:
            r = r.point(lambda v: clamp(int(v * 0.92), 0, 255))
            b = b.point(lambda v: clamp(int(v * 1.08), 0, 255))
        img = Image.merge("RGB", (r, g, b))
        if alpha is not None:
            img.putalpha(alpha)
        return ImageEnhance.Color(img).enhance(1.1 if name == "warm" else 1.05)
    if name == "vivid":
        img = ImageEnhance.Color(img).enhance(1.4)
        return ImageEnhance.Contrast(img).enhance(1.15)
    if name == "noir":
        img = ImageOps.grayscale(img)
        return ImageEnhance.Contrast(img).enhance(1.25)
    if name == "sepia":
        img = ImageOps.grayscale(img)
        return ImageOps.colorize(img, black="#1a120b", white="#f5e6c8")
    raise ValueError("unknown filter: %s" % name)


def apply_op(img, op):
    name = op.get("op")
    if name == "crop":
        return apply_crop(img, op)
    if name == "resize":
        return apply_resize(img, op)
    if name == "rotate":
        return apply_rotate(img, op)
    if name == "flip":
        return apply_flip(img, op)
    if name == "adjust":
        return apply_adjust(img, op)
    if name == "grayscale":
        from PIL import ImageOps

        return ImageOps.grayscale(img)
    if name == "autocontrast":
        from PIL import ImageOps

        return ImageOps.autocontrast(img, cutoff=float(op.get("cutoff", 0)))
    if name == "filter":
        return apply_filter(img, op)
    raise ValueError("unknown op: %s" % name)


def main():
    parser = argparse.ArgumentParser(description="SanRemes image edit runner")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--ops", required=True, help="JSON array of edit ops")
    args = parser.parse_args()

    try:
        from PIL import Image
    except ImportError:
        fail("Python has no Pillow installed, so image editing cannot run. Run: pip install Pillow")
        return

    try:
        ops = json.loads(args.ops)
    except (ValueError, TypeError):
        fail("The edit steps are not valid JSON.")
        return
    if not isinstance(ops, list) or not ops or len(ops) > MAX_OPS:
        fail("Send between 1 and %d edit steps." % MAX_OPS)
        return

    try:
        with Image.open(args.input) as img:
            img.load()
            img = img.convert("RGBA") if img.mode in ("RGBA", "LA", "PA") else img.convert("RGB")
            for op in ops:
                if not isinstance(op, dict):
                    raise ValueError("each edit step must be an object")
                img = apply_op(img, op)
            ext = args.output.rsplit(".", 1)[-1].lower() if "." in args.output else "png"
            if ext in ("jpg", "jpeg"):
                img.convert("RGB").save(args.output, format="JPEG", quality=92)
            elif ext == "webp":
                img.save(args.output, format="WEBP", quality=90)
            else:
                img.save(args.output, format="PNG")
            print(json.dumps({"ok": True, "file": args.output, "width": img.width, "height": img.height}))
    except FileNotFoundError:
        fail("Could not open %s: no such file." % args.input)
    except Exception as exc:
        fail("Editing failed: %s" % str(exc)[:300])


if __name__ == "__main__":
    main()
