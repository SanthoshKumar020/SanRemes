# PhotoCraft edit pipeline

How PhotoCraft's editing model maps onto the edit surface for SanRemes
generated images, what the pipeline is, and what a fuller editor would
need next.

## What PhotoCraft is

PhotoCraft (storytold/photocraft, 82,041 stars at the time of study,
dual-licensed MIT OR Apache-2.0) is an open-source, clean-room
reimplementation of Adobe Photoshop in pure Rust — early alpha. Its
editing model, from its README and source (`crates/algo`, `crates/ops`,
`crates/engine-core`):

- **Layers, done properly:** groups, clipping masks, pixel and vector
  masks, fill layers, adjustment layers, live smart objects with smart
  filters, 27 Photoshop blend modes plus six Paint.NET variants.
- **16 adjustment layers** that also apply directly to pixels: Levels,
  Curves, Vibrance, Hue/Saturation, Black & White, Channel Mixer,
  Gradient Map, Photo Filter, Selective Color, Color Lookup (.cube,
  .3dl, .look), plus Shadows/Highlights, Replace Color, Match Color,
  HDR Toning, Desaturate and Equalize. Auto Tone, Auto Contrast and
  Auto Color are one-click essentials.
- **Transform:** Free Transform (scale, rotate, skew, distort,
  perspective), exact 90° and 180° rotations and flips, Crop and
  Perspective Crop, Image and Canvas Size.
- **Filters:** blurs (Gaussian, Box, Motion, Radial, Surface, Smart,
  Lens, Shape, Blur Gallery), sharpening, Reduce Noise, distortions
  (Twirl, Wave, Ripple, Displace, Shear, Zig Zag), Pixelate, Stylize
  (Oil Paint, Wind, Extrude), Render (Clouds, Fibers, Lens Flare,
  Lighting Effects).
- **Selections:** marquees, lassos, Magic Wand, Quick Selection, Object
  Selection, Select Subject (on-device), Select and Mask.
- **Background removal:** a remove-background command that masks the
  subject (`crates/engine-core/src/cmd/cutout_cmds.rs`).
- **Formats:** PSD and PSB round trips, layered TIFF, OpenRaster, XCF,
  .kra, plus flat PNG, JPEG, TIFF, WebP, GIF, BMP, TGA, ICO, QOI, PNM,
  OpenEXR, HDR and FITS.
- **Automation:** every action is one of 500+ registered engine
  commands, drivable from the UI, a headless CLI, a JSON control
  channel or an MCP server.

What was **not** verified: none of it was run. There is no Rust
toolchain on this VM and the task forbids installing one, so no
PhotoCraft binary was built and no behaviour was observed live. The
mapping below rests on the README and the source layout only.

## Operation mapping

| PhotoCraft operation | SanRemes implementation | Notes |
|---|---|---|
| Crop / Perspective Crop | `crop` op | Axis-aligned only; no perspective crop |
| Image Size (resample) | `resize` op (width/height or scale) | Lanczos; PhotoCraft's resample algorithms are not reproduced |
| Free Transform rotate, exact 90°/180° rotations | `rotate` op | 90/180/270 are exact transposes; other angles rotate with expansion |
| Flip horizontal / vertical | `flip` op | |
| Brightness/Contrast, Hue/Saturation, Vibrance | `adjust` op (brightness, contrast, saturation, sharpness) | Factors, 1.0 is neutral; no per-channel Curves or Levels yet |
| Desaturate | `grayscale` op | |
| Auto Contrast | `autocontrast` op (optional cutoff) | Histogram stretch; Auto Tone and Auto Color are not ported |
| Photo Filter / named looks | `filter` presets: warm, cool, vivid, noir, sepia | Fixed recipes built from the adjust steps above |
| Levels, Curves, Channel Mixer, Gradient Map, Selective Color, Color Lookup, Shadows/Highlights, Replace Color, Match Color, HDR Toning | Gap | Needs per-channel curves/levels support in the sidecar |
| Filters (blur, sharpen, distort, stylize, render) | Gap, except `adjust` sharpness | PIL has the primitives (GaussianBlur, UnsharpMask); not wired yet |
| Layers, masks, adjustment layers, blend modes, smart objects | Gap | Single flat image only; no layer model |
| Selections, Select Subject, Select and Mask | Gap | No selection model; crop is the only region operation |
| Background removal (cutout) | Gap | Needs a segmentation model; nothing local and free is installed |
| PSD / layered formats | Gap | PNG, JPEG and WebP only; generated images are flat |
| History, undo, non-destructive stack | Partial | Each edit writes a new file (`<name>-edited.<ext>`); the input is never modified, so the original is the undo |

## The edit pipeline

```
generated image (dataDir/image/*.png)
  -> POST /api/admin/image/edit  { file, output?, ops: [...] }
  -> resolveEditFile: file name confined to dataDir/image
  -> normalizeEditOps: 1-20 steps, each validated and clamped
  -> server/image/edit.ts: editImageFile
  -> server/image/edit-run.py (Pillow, local subprocess, no network)
  -> <name>-edited.<ext> in the same folder
```

- **Engine:** Pillow 10.2.0, already installed on this VM. No new
  dependency, no system install, no paid service. `sharp` is not
  installed; ffmpeg is present but is the wrong tool for pixel ops.
- **Capability:** `image.change`, same as generation. The route records
  an admin action (`image.edit`).
- **Safety:** the route takes file *names*, not paths. `resolveEditFile`
  refuses absolute paths, separators and `..`, so an edit can never
  read or write outside the image folder. The sidecar takes argv only,
  never a shell, and writes only the output path it is given. Ops are
  capped at 20 steps and 4096 px per side.
- **Formats:** output format follows the output extension: PNG, JPEG
  (quality 92, alpha dropped) or WebP (quality 90).
- **Timeout:** 60 s per edit; the sidecar runs in its own process group
  so a timeout kills the whole group.

## What a fuller editor would need next

1. **Per-channel curves and levels** in the sidecar (PIL point LUTs)
   — the closest PhotoCraft parity for tone work.
2. **Blur and sharpen filters** (GaussianBlur, UnsharpMask) as named
   ops, then a small filter set.
3. **A layer model** before anything resembling masks, selections or
   blend modes — that is the real jump, and it is out of scope for the
   generated-image surface.
4. **Background removal** needs a local segmentation model (e.g. a
   rembg-style ONNX model) downloaded with consent; nothing suitable
   is installed today.
5. **PSD export** is not feasible with Pillow alone; it would need a
   dedicated writer.
6. **A bot-facing skill** (probe, edit, verify) mirroring
   `skills/image-generation/SKILL.md`, once the route has been used
   from the admin surface.
