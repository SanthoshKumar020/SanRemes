# FilmCraft (storytold/filmcraft) — attribution

Source: https://github.com/storytold/filmcraft — MIT OR Apache-2.0
(dual-licensed; see `LICENSE-MIT` and `LICENSE-APACHE` upstream),
19,204 stars (GitHub API, 2026-11-29), version 0.21.0. The full license
text lives upstream; no FilmCraft code is copied into this repo.

Copyright (c) 2026 ArtCraft Team and the FilmCraft contributors (upstream LICENSE-MIT and NOTICE, verified 2026-11-29).

FilmCraft is an open-source, professional non-linear video editor written
in pure Rust: native on macOS, Windows and Linux, and in the browser via
WebAssembly. It is in alpha (its README, re-measured 2026-10-10, claims
~86% feature breadth and ~56% "ready for real work"). Its H.264, HEVC,
ProRes and AAC codecs are its own Rust code, written from the public
specifications — there is no FFmpeg inside it.

## What was studied

Read-only source study of a `--depth 1` clone (never run, built or
installed — this VM has no Rust toolchain). The timeline model was read
in `crates/project/src/sequence.rs` (Sequence), `crates/project/src/track.rs`
(TrackItem, Transition, Track) and `crates/time/src/lib.rs` (integer ticks);
the edit operations in `crates/edit/src/`; the transition catalogue in
`crates/project/src/vtransition.rs` (84 transitions, stable ids such as
`cross_dissolve`); interchange in `crates/interchange/src/edl.rs` (CMX 3600)
and the FCP7 / FCPXML / OTIO / AAF / OMF modules; export in
`crates/export/src/` (presets, pipeline, loudness normalization); and the
README's Edit, Color, Audio, Export, Interchange and Status sections plus
`docs/gaps.md`. The full concept-by-concept mapping is in
`docs/video/filmcraft-nle-mapping.md`.

## What was ported

Only the shape of the model, rewritten in this repo's own TypeScript:

- `server/video/timeline.ts` — Timeline / Track / Clip / Transition types,
  validation (overlaps, gaps, ordering, transition edges and handles) and a
  compiler that turns a timeline into ffmpeg `filter_complex` / `concat` /
  `xfade` argv on the assembly path `server/motion-local.ts` already uses.
- `server/video/timeline.test.ts` — focused tests, including a golden ffmpeg
  command for a two-clip cut.

The port deliberately keeps SanRemes conventions where FilmCraft differs:
time is seconds (FilmCraft uses integer ticks at 254,016,000,000 per second)
and rendering is ffmpeg (FilmCraft renders with its own codecs and GPU
compositor).

## What was deliberately NOT included

- **No FilmCraft code, and no Rust embed.** No Rust source was copied, no
  dependency was added, and no FilmCraft binary is run. A full embed is out
  of scope: there is no Rust toolchain on this VM, and SanRemes's video
  stack is ffmpeg-based.
- **No interchange import.** CMX 3600 EDL, FCP7 XML, FCPXML, OTIO, AAF and
  OMF were studied only. SanRemes cannot read or write any of them yet.
- **No speed change, reverse playback, keyframes, colour grading, effects,
  captions, multicam, nesting or multi-track video compositing.** The
  timeline compiles one flattened video track; the rest is listed as a gap
  in `docs/video/filmcraft-nle-mapping.md`.
- **No constant-power audio crossfade.** Audio fades over each half of a
  video dissolve instead; the dip is documented on `compileTimeline`.
- **No edit UI.** There is no timeline panel; the module is a data model and
  a compiler for later wiring.
