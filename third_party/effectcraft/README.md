# EffectCraft (storytold/effectcraft) — attribution

Source: https://github.com/storytold/effectcraft — MIT OR Apache-2.0
(dual licence; `LICENSE-MIT` and `LICENSE-APACHE` upstream),
v0.26.0, commit `0e0d712` (2026-11-29), 9,335 stars. The full licence
texts live upstream; no EffectCraft code, asset, or file is copied into
this repo.

Copyright (c) 2026 ArtCraft Team and the EffectCraft contributors (upstream LICENSE-MIT and NOTICE, verified 2026-11-29).

EffectCraft is a pure-Rust motion graphics and visual effects studio:
compositions of layers (solids, shapes, text, footage, nested comps,
nulls, adjustment layers, cameras, lights), keyframed properties with
linear / Bezier / hold interpolation and a graph editor, 308 effects,
layer styles, JavaScript expressions (`wiggle`, `loopOut`), 3D cameras
and lights, and a render queue, native on macOS, Windows and Linux and
in the browser. Projects are versioned JSON (`.ecproj`); Lottie import
and export are built in. It uses no FFmpeg — decoding and encoding are
pure Rust.

## What was studied

- `README.md` — the feature model quoted above.
- `crates/keyframe/src/lib.rs` + `value.rs` — the keyframe model:
  temporal interpolation (`Interp`: Linear, Bezier, Hold), per-side
  `Ease { speed, influence }`, Easy Ease (speed 0, influence 1/3),
  auto/continuous Bezier tangents from neighbours, spatial Bezier
  motion paths with arc-length tables, and the `Value` enum (Scalar,
  Vec2, Vec3, Colour, Bool, Enum, Path, Text, Layer, Gradient, Str).
- `crates/effects/src/catalog.rs` — the 308-effect catalog; its only
  transition entry is `ec.transition.cardwipe`.
- `Cargo.toml` — workspace version 0.26.0, Rust 1.95, licence
  `MIT OR Apache-2.0`.

Studied read-only from a depth-1 clone (`~/workspace/effectcraft-check`,
never built, run, or installed). No Rust toolchain exists on this VM,
so nothing from the repo was executed; the study is source-level only.

## What was ported (as patterns, in `server/video/keyframes.ts`)

- The keyframe track shape: property + time-ordered keys, scalar and
  vector values, validated (increasing times, one value shape).
- The three interpolation kinds (linear / Bezier / hold), with named
  easings (`linear`, `ease-in`, `ease-out`, `ease-in-out`, `hold`) plus
  arbitrary cubic-Bezier easings, a sampler (`sampleTrack`) and a
  compiler to ffmpeg `if`/`pow` expressions (`trackExpression`).
- Animatable transform compilers for the Motion ffmpeg path: opacity,
  scale, zoompan (Ken Burns), rotation, overlay position, fade in/out.
- A named transition library (`TRANSITIONS`: cut, fade, crossfade,
  dissolve, slide, wipe) mapped onto ffmpeg's `xfade` filter.

The mapping, usage, and the ffmpeg facts the compilers depend on are in
`docs/video/effectcraft-motion-patterns.md`. The compilers were verified
against the local ffmpeg (8.1.2): the opacity (`geq`), scale
(`eval=frame`), zoompan (`time`), rotate (`t`), overlay (`t`) and
`xfade` forms all render real clips.

## What was deliberately NOT ported

- **No Rust code** — SanRemes is TypeScript/ffmpeg; the port is
  patterns only, rewritten for ffmpeg filter expressions.
- **No layer model** — no solids/shapes/text/footage/nested comps,
  parenting, track mattes, blend modes, or motion blur. Motion's local
  provider already assembles scenes as labelled ffmpeg inputs; tracks
  animate one property of one input at a time.
- **No effect catalog** — the 308 effects and their parameters are not
  modelled; only transform properties and fades are compiled.
- **No expressions engine** — no `wiggle`/`loopOut`/layer-reference
  JavaScript; the ffmpeg expression compiler is the expression surface.
- **No auto/continuous Bezier or spatial motion paths** — ffmpeg
  expressions have no neighbour state; easing is fixed at authoring time.
- **No render queue, `.ecproj` projects, or Lottie import/export.**
