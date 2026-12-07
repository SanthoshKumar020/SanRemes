# FilmCraft NLE concepts → SanRemes

Study of FilmCraft (storytold/filmcraft, version 0.21.0, MIT OR Apache-2.0,
19,204 stars per the GitHub API on 2026-11-29), from a read-only
`--depth 1` clone. FilmCraft is a professional non-linear video editor in
pure Rust, in alpha; its README (re-measured 2026-10-10) claims ~86%
feature breadth and ~56% "ready for real work". Its H.264, HEVC, ProRes
and AAC codecs are its own Rust code from the public specifications —
there is no FFmpeg inside it. No FilmCraft code was copied and nothing
from it was run, built or installed: this VM has no Rust toolchain.

What was read: `crates/project/src/sequence.rs` (Sequence),
`crates/project/src/track.rs` (TrackItem, Transition, Track),
`crates/time/src/lib.rs` (integer ticks), `crates/edit/src/`
(three-point editing, trims, transitions), `crates/project/src/vtransition.rs`
(the transition catalogue), `crates/interchange/src/edl.rs` (CMX 3600) and
the FCP7 / FCPXML / OTIO / AAF / OMF modules, `crates/export/src/`
(presets, pipeline, loudness), the README's Edit, Color, Audio, Export,
Interchange and Status sections, and `docs/gaps.md`.

## Concept map

| FilmCraft concept | Where it lives upstream | SanRemes equivalent | Status |
|---|---|---|---|
| Sequence (settings + tracks) | `crates/project/src/sequence.rs` — width/height/fps/PAR, sample rate to 384 kHz, colour pipeline, video/audio/caption/submix tracks, markers, mark in/out, work area | `Timeline` in `server/video/timeline.ts` — name, width/height/fps, sample rate, video/audio tracks, markers | Ported, reduced: no caption or submix tracks, no colour pipeline, no work area |
| Exact time | `crates/time/src/lib.rs` — integer `Tick`s at 254,016,000,000/s, exact for 23.976 / 29.97 drop-frame / 59.94 | Seconds (`number`), as in `server/video/ffmpeg-ops.ts` | Deliberate difference: ffmpeg filter time is seconds; frame-exact drift is not a SanRemes concern at this layer |
| TrackItem (clip) | `crates/project/src/track.rs` — id, timeline start, duration, `source_in`, speed (negative = reverse), enabled, link, effects, `gain_db`, frame hold, `scale_to_frame` | `TimelineClip` — id, source, source in/out, timeline start, gain, `hasAudio`, enabled | Ported, reduced: speed is always 1 (no speed change or reverse), no frame hold, no linked selection, no per-clip effects |
| Track | `crates/project/src/track.rs` — kind Video/Audio, items, transitions, locked, sync lock, enabled, muted, solo, channels, volume/pan, mixer inserts | `TimelineTrack` — id, kind, name, clips, transitions, enabled, muted | Ported, reduced: no lock/sync-lock/solo, no per-track volume/pan/mixer |
| No-overlap invariant | `Track::check()` — items do not overlap, durations positive | `validateTimeline` — overlap, ordering and positive-duration errors | Ported |
| Transition | `crates/project/src/track.rs` — id, effect, start, duration, `from`/`to` as `Option<ClipId>` (one may be `None` for a fade), `TransitionAlign` CenterAtCut / StartAtCut / EndAtCut | `TimelineTransition` — kind cross-dissolve / fade-in / fade-out, duration, `fromClipId` / `toClipId`, align center / start / end | Ported in the model; the compiler takes center-aligned cross-dissolves only (start/end align is a validation error in v1) |
| Transition catalogue | `crates/project/src/vtransition.rs` — 84 transitions in 10 folders plus Legacy, stable ids (`cross_dissolve`), parameters not animatable | One transition kind implemented: cross-dissolve (`xfade=transition=fade`) plus fade in/out (`fade` / `afade`) | Gap: wipes, slides, 3D and the other 80+ transitions have no ffmpeg equivalent wired up |
| Dissolve handles | Centered transitions consume media on both sides of the cut | The compiler extends each side's input by half the dissolve (`-ss` / `-t`) and validates the incoming clip has that much media before its in-point | Ported; the outgoing side's media past its out-point cannot be checked without probing, and is a documented assumption |
| Three-point editing, trims | `crates/edit/src/` — insert/overwrite/lift/extract, ripple/roll/slip/slide/rate-stretch/razor, trim and slip monitors, dynamic trimming | Nothing: no edit operations exist, only a static timeline | Gap: needs an edit-command layer before any UI |
| Audio tracks, mixer | Track Mixer with faders/pan/mute/solo, five insert slots, sends, submixes, Mix track; automation Read/Latch/Touch/Write; clip gain; constant-power crossfades | Audio tracks mix with `adelay` + `amix`; clip gain via `volume`; fades via `afade` | Partial: no per-track volume/pan, no inserts/sends/submixes, no automation, and audio crossfades dip instead of holding constant power (each side fades over its half of the dissolve) |
| Loudness | Meters to ITU-R BS.1770 / EBU R128 (matches ffmpeg `ebur128` to 0.1 LU); loudness normalization on export | `loudnessNormalizeArgs` in `server/video/ffmpeg-ops.ts` (`loudnorm=I=-14`) and `-14 LUFS` in `exportArgs` | Equivalent at the export step; no live meters |
| Colour | Basic Correction, Creative looks, Curves, Wheels, HSL Secondary, Vignette; GPU compositor in linear light; scopes | Nothing | Gap |
| Titles and captions | Text engine with OpenType shaping; graphic clips; caption tracks (SRT/WebVTT/SCC import/export, burn-in) | `burnCaptionsArgs` in `server/video/ffmpeg-ops.ts` (SRT burn-in) | Partial: burn-in only, no caption tracks or text engine |
| Export | Own encoders: H.264 MP4 + AAC, ProRes 422 HQ, MJPEG QuickTime, MXF OP1a/OP-Atom, PNG sequences, GIF, WAV; background jobs; render previews | `exportArgs` in `server/video/ffmpeg-ops.ts` (per-platform vertical presets, libx264/aac) and `compileTimeline` (`-t`-clamped libx264/yuv420p + aac) | Partial: ffmpeg instead of own encoders; no background jobs or preview cache |
| Interchange (EDL) | `crates/interchange/src/edl.rs` — CMX 3600: cut/dissolve/wipe/key, `M2` speed lines, one EDL per track | Nothing: no EDL reader or writer | Gap: the timeline model is the right input for a future CMX 3600 writer |
| Interchange (other) | FCP 7 XML, FCPXML 1.9–1.11, OpenTimelineIO, AAF, OMF 2.0 | Nothing | Gap |
| Agent control | 650+ engine commands; UI, CLI, JSON control channel and MCP server dispatch the same commands | Nothing FilmCraft-shaped; SanRemes has its own MCP tools and Motion provider | Gap, and a design question, not a port |
| Project safety | Atomic saves, rolling auto-save versions, crash-recovery journal | Nothing | Gap: timelines are in-memory values until a caller persists them |

## What was built

`server/video/timeline.ts` plus `server/video/timeline.test.ts` (20 tests).
The compiler emits argv for the ffmpeg assembly path
`server/motion-local.ts` already uses — inputs first, one `-filter_complex`,
`-map` of the filtered streams, libx264 / yuv420p, aac, `+faststart` — so
there is no second renderer. Cuts use `concat`; gaps become black `lavfi`
segments; cross-dissolves become an `xfade` chain; audio is positioned
with `adelay` and mixed with `amix`; the render is clamped to the video
duration with `-t`, so a music bed running past the last frame does not
stretch the output. The HyperFrames render path is still UNVERIFIED; this
module does not touch it.

## Verification

Unit tests pass (20/20, `vitest run server/video/timeline.test.ts`).
The compiled commands were also run against real ffmpeg 8.1.2 on synthetic
sources in `/tmp` (`testsrc2` video + `sine` audio): a two-clip cut rendered
20 s, a 2 s cross-dissolve rendered 20 s, a 5 s gap rendered 25 s of black
between the clips, and a 30 s music bed under a 10 s picture rendered 10 s
after the `-t` clamp was added. FilmCraft itself was not run: no Rust
toolchain exists on this VM, and its alpha desktop app is out of scope for
this build.

## What an NLE edit surface would need next

1. Wiring: a caller that builds a `Timeline` from a bot turn or a saved
   project and hands `compileTimeline` output to the existing ffmpeg runner.
   Nothing is wired yet; `server/index.ts` was not touched.
2. Persistence: a project file format for timelines (JSON of the `Timeline`
   type is the obvious v1), plus atomic save / auto-save.
3. Edit operations: insert/overwrite/lift/extract and ripple/roll/slip
   trims as functions over `Timeline`, before any UI.
4. Multi-track video: V2 overlays need `overlay` compositing in the
   compiler; the v1 single-track limit is a validation error.
5. Speed and reverse: `setpts` / `atempo` (and reverse video) per clip.
6. Interchange: a CMX 3600 writer from `Timeline` first (smallest surface),
   then FCPXML/OTIO if a real import need appears.
7. A timeline panel UI, preview playback, and constant-power audio
   crossfades (`acrossfade`).

## Deliberately NOT built

A full FilmCraft embed (no Rust toolchain, no copied Rust code, no added
dependency); EDL/FCPXML/OTIO/AAF/OMF import or export; speed/reverse;
keyframes, colour, effects, captions, multicam, nesting; multi-track video
compositing; a timeline UI; any change to `server/index.ts`.
