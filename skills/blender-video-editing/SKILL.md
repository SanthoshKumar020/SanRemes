---
name: blender-video-editing
description: "Cut video in Blender's Video Sequencer: assemble clips and image sequences with crossfades and titles, fade music under dialogue, and match-move a camera with motion tracking for VFX shots."
---

# Video Editing & Motion Tracking

Two jobs, one skill: cutting rendered shots and footage together in the Video Sequencer (VSE), and match-moving a camera to footage with motion tracking. The edit lives in its own `Edit` scene so the 3D scenes stay untouched. Plain encoding of finished frames is the repo's `ffmpeg` skill; this skill is for the cut itself and for tracking.

## When to use this skill

- Rendered clips or footage must be cut together with crossfades, titles, and music.
- A camera must match-move to live footage for a VFX shot.
- Shaky footage needs stabilisation, or a screen or sign needs replacing.

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. Match the frame rate first: the edit rate is the footage and render rate (24 fps in this pack). Mixed rates drift audio; re-render or retime instead. Footage must pass through untouched: set the view transform to Standard in the edit scene, because the 3D colour transform (AgX) shifts footage colours — it turns pure red into roughly 0.86/0.23/0.13. Grade on purpose with strip modifiers instead.

## 1. Build the edit

Create a separate scene for the edit. Clips go on alternating channels 1 and 2, crossfades on channel 3, the title on channel 4, clip audio on 6 and 7, and music on 8, trimmed to the edit with a volume fade-out at the end. A clip may be a movie, a still (with a still duration), a folder of frames, or a `####` pattern. Each crossfade overlaps the previous clip by the crossfade length, so the edit gets shorter by that much per cut. Re-running replaces the previous edit.

```python
import bpy
scene = bpy.data.scenes.new(name="Edit")
scene.sequence_editor_create()
seq = scene.sequence_editor
strips = seq.strips
scene.render.fps = 24
scene.view_settings.view_transform = 'Standard'
scene.render.image_settings.media_type = 'VIDEO'
scene.render.image_settings.file_format = 'FFMPEG'
scene.render.ffmpeg.format = 'MPEG4'
scene.render.ffmpeg.codec = 'H264'
scene.render.ffmpeg.audio_codec = 'AAC'
scene.render.ffmpeg.audio_bitrate = 192
a = strips.new_movie(name="sh010", filepath="//renders/sh010/",
                     channel=1, frame_start=1)
b = strips.new_movie(name="sh020", filepath="//renders/sh020/",
                     channel=2, frame_start=a.frame_final_end - 12)
x = strips.new_effect(name="xfade", type='CROSS', channel=3,
                      frame_start=b.frame_start, frame_end=b.frame_start + 12,
                      seq1=a, seq2=b)
title = strips.new_effect(name="Title", type='TEXT', channel=4,
                          frame_start=1, frame_end=240)
title.text = "Project"
music = strips.new_sound(name="Music", filepath="//music.wav",
                         channel=8, frame_start=1)
music.frame_final_end = b.frame_final_end
```

On Blender 5.0 and later, set `image_settings.media_type = "VIDEO"` before `file_format = "FFMPEG"`; the order matters. On 5.2 and later, `new_movie` and `new_sound` take a `stream` argument to pick a stream from multi-track files. Per-strip colour: `strip.colorspace_settings.name` — sRGB for 8-bit video, Linear Rec.709 for EXR renders. Heavy footage gets proxies (`strip.use_proxy = True`, 25 or 50%, then `sequencer.rebuild_proxy`); 5.2 builds proxies only, with no timecode files. Render the edit scene with `bpy.ops.render.render(animation=True)`; it renders the sequencer only when `scene.render.use_sequencer` is on and the strips are in the scene being rendered. Output to `.mp4` is H.264 plus AAC 192k stereo; any other path is PNG frames.

## 2. Editing rules

- Mixed frame rates drift audio. Re-render or retime with a SPEED effect instead of hoping.
- Removing a clip also removes its effect strips. Collect names before deleting in loops.
- Image sequences must be contiguous. Missing frames show as black.
- Strip keyframes live on the scene's action, and timing uses the left and right handles and the duration.
- On 5.3, the overlap mode changed from EXPAND to RIPPLE; strips are no longer clamped to their content by default. Check the installed version's behaviour before trimming by hand.

## 3. Motion tracking (live session only)

Tracking needs the Clip Editor, which needs a window, so it runs in the live Blender session on the laptop, not headless. Detect features at the first and last frame, track both ways, delete tracks shorter than the minimum frame count, solve, delete tracks above the maximum error in pixels, and re-solve. Quality bars: under 0.3 px is great, under 0.5 good, over 1 px slides. Give the focal length and sensor size whenever they are known — the solver is far more stable than when refining the focal — and set the sensor before the focal, because the focal is stored in pixels. A nodal pan (the camera only rotates) needs a rotation-only solve; a normal solve fails without parallax.

```python
import bpy
clip = bpy.data.movieclips.load("//shots/sh010.mp4")
clip.tracking.settings.default_motion_model = 'Loc'
tracking = clip.tracking
tracking.tracks.new(name="T01", frame=1)
# Detect, track, solve, and prune from the Clip Editor UI:
# the operators need the Clip Editor area active, so the person opens
# the Movie Clip Editor first, then the bot runs the detect, track,
# and solve operators and reports the solve error in pixels.
```

After solving, set up the tracking scene (camera plus Camera Solver constraint, background footage, frame range), then orient the scene: select three floor tracks and set the floor plane, one track for the origin, two tracks a known distance apart for the scale. Without that, the scale and the up direction are arbitrary. Other jobs: screen or sign replacement uses a plane track on four or more tracks of a planar surface; shaky footage uses 2D stabilisation with tracking points; points for modelling come from bundles to mesh.

Shooting tips that make solves work: fast shutter (little motion blur), real parallax (move the camera, do not just pan), textured static surfaces at several depths, no rolling-shutter whip pans, and a lens grid shot to calibrate distortion on wide lenses.

## Check it worked

- The edit plays end to end at the right frame rate with no audio drift, crossfades landing on their cuts, and the title and music fade where they should.
- The output file decodes back with the expected frame count and size.
- The camera solve reports under 0.5 px error, and the tracked camera reproduces the footage motion when the background is shown.
- The edit scene is separate from every 3D scene, and the 3D scenes are untouched.

## Limits

- Motion tracking runs only in the live session with the Clip Editor open. It cannot run headless, and the solve quality depends on the footage: textureless walls, heavy motion blur, and whip pans do not track.
- The VSE is an editor, not a finishing tool: heavy grading and compositing belong in the compositor or an external editor, not in strip modifiers.
- Blender 5.x renamed sequencer internals (strips, handles, overlap modes). If a call fails on the installed version, look it up with `bpy_api_lookup` instead of guessing; the version on the laptop decides.
