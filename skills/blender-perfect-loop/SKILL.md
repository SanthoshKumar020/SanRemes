---
name: blender-perfect-loop
description: "Check and fix a Blender clip so every animated camera and object property returns exactly to its frame-0 value at the loop point, and verify the loop by comparing the first and last rendered frames."
---

# Perfect Loop

A guarantee, not a move. This skill takes a clip that is meant to loop
and makes the loop seamless: every animated property, camera and
object alike, returns exactly to its frame-0 value at the loop point,
and nothing random or uncached is allowed to change between repeats.
Then it verifies the result by comparing the first and last rendered
frames and by playing the clip on loop. Use it as the final pass on
any looping clip, including ones built with `blender-turntable` or
`blender-dynamic-loop`.

## When to use this skill

- The person wants a seamless loop, a perfect loop, or a clip that
  repeats without a visible jump.
- A loop already renders with a jump at the join and the cause is not
  obvious.
- As the last check before delivering any looping clip, even one that
  looks fine on a single playthrough.

## Prerequisites

- Blender is open on the person's Windows laptop, with the MCP for
  Blender addon server running. The MCP server is started with
  `uvx mcp-for-blender` and talks over a TCP socket on localhost, port
  9876 by default.
- The scene is saved. Save the .blend file before running any code
  through the MCP server, because `execute_code` runs arbitrary Python
  inside Blender.
- The clip already has its animation, and the loop length is decided.
  The rendered range is frames 0 to N minus 1, and frame N is the loop
  point, identical to frame 0. Default loop length is 120 frames, 5
  seconds at 24 fps.
- The render defaults for this pack are Eevee, 1920x1080, 24 fps, PNG
  sequence output. On Blender 4.2 and later the Eevee engine id is
  `BLENDER_EEVEE_NEXT`; on earlier versions it is `BLENDER_EEVEE`.

## The workflow

1. **Check the connection.** Send a ping and read the scene:
   ```json
   {"type": "ping", "params": {}}
   {"type": "get_scene_info", "params": {}}
   ```
   Ping returns `{"pong": true}`. If either call fails, the addon
   server is not running and the person needs to start it before
   anything else.
2. **Fix the frame range first.** The most common loop bug is an
   off-by-one range. For a 120 frame loop, the render must cover
   frames 0 to 119, never 0 to 120, because frame 120 is a duplicate
   of frame 0 and would appear twice at the join:
   ```python
   import bpy
   scene = bpy.context.scene
   scene.frame_start = 0
   scene.frame_end = 119
   ```
   If the person says the loop is 10 seconds, that is 240 frames and
   the range is 0 to 239. Confirm the length with the person rather
   than assuming it.
3. **Audit every animated property.** List every object with animation
   data and print the value of each animated property at frame 0 and
   at the loop point, frame N. Any value that differs is a jump:
   ```python
   import bpy
   scene = bpy.context.scene
   loop_frame = 120
   for obj in bpy.data.objects:
       if obj.animation_data and obj.animation_data.action:
           for fcurve in obj.animation_data.action.fcurves:
               scene.frame_set(0)
               start = fcurve.evaluate(0)
               end = fcurve.evaluate(loop_frame)
               if abs(start - end) > 0.0001:
                   print(obj.name, fcurve.data_path, fcurve.array_index, start, end)
   ```
   This prints only the mismatches. Run it through `execute_code` and
   read the captured stdout. Do the same check for camera lens, light
   energy, and material values if any of them are animated: they live
   on the camera data, light data, and material node trees rather
   than on objects, so the object loop above does not cover them. If
   a value is animated but its last keyframe sits before the loop
   point, the value at the loop point is the held value of that last
   keyframe, which is what the audit measures, and it is still a jump
   if it differs from frame 0.
4. **Fix each mismatch by copying the frame-0 keyframe.** For a
   property that should return to its start value, add a keyframe at
   the loop point with the frame-0 value. Do not delete the existing
   keyframes and do not change the middle of the motion; only the
   endpoint needs fixing. For a rotation that should complete a full
   turn, the loop-point keyframe holds 360 degrees while frame 0
   holds 0 degrees: the values differ as numbers but the pose is
   identical, so this is the one case the audit flags that is not a
   bug. Confirm it is a full 360 degrees and nothing else, such as
   350 or 370, before ignoring the warning.
5. **Check the random and simulated elements.** Go through this
   checklist and fix anything that applies:
   - Particles: a particle system with an unseeded random value will
     look different on every playthrough. Set a fixed seed on every
     particle system in the scene, and make the particle lifetime and
     emission range fit inside the loop so no particle is born or dies
     at the join.
   - Physics: cloth, soft body, and rigid body simulations must have
     their cache baked over exactly the loop range, and the bake must
     start from the same state every time. A cache that runs past the
     loop point, or that was baked for a different frame range, will
     not repeat. Re-bake after any change to the frame range.
   - Noise and procedural textures: any texture driven by time, or by
     a random value that changes per frame, breaks the loop unless it
     is driven by a cyclic value. If a material shimmers differently
     on every repeat, that is the cause.
   - World and background: the world background, the sky, and any
     background element must be static, or animated cyclically with
     the same period as the loop. A drifting cloud or a slowly
     changing sky colour will jump at the join.
   - Lights: a flickering or pulsing light must complete a whole
     number of pulses inside the loop. A pulse that is halfway through
     at the loop point will jump.
6. **Render the frames and compare the ends.** Render the full
   sequence, then compare the first rendered frame with the frame
   after the last one. The simplest reliable check is to render one
   extra frame, frame N, and compare it against frame 0 pixel by
   pixel. They must match. A quick way to do the comparison is with
   Python and Pillow on the person's laptop:
   ```python
   from PIL import Image, ImageChops
   first = Image.open("C:/renders/loop/frame_0000.png")
   last = Image.open("C:/renders/loop/frame_0120.png")
   diff = ImageChops.difference(first.convert("RGB"), last.convert("RGB"))
   print("identical" if diff.getbbox() is None else "different")
   ```
   If Pillow is not installed, compare the two frames by eye at full
   size instead, and be honest that it is a visual check. Either way,
   do not skip this step: a loop that looks right on the timeline can
   still jump in the render.
7. **Encode and play on loop.** Encode the frames 0 to N minus 1
   only, never including the extra frame N:
   ```bash
   ffmpeg -framerate 24 -i frame_%04d.png -c:v libx264 -pix_fmt yuv420p out.mp4
   ```
   Then play the clip on loop at least three times and watch the join.
   A jump that the frame comparison missed, usually a motion that
   eases into the join instead of arriving at a steady speed, shows up
   here as a hesitation rather than a visible cut. If there is a
   hesitation, check the interpolation of the keyframes nearest the
   loop point: a spin or an orbit needs linear interpolation at the
   join, while a bob or a rise needs sine.

## Check it worked

- The audit in step 3 prints no mismatches other than full 360
  degree rotations.
- The frame comparison in step 6 reports the first and loop-point
  frames as identical.
- The encoded clip plays on loop three times with no visible cut and
  no hesitation at the join.
- If any of the three checks fails, the loop is not finished. Fix the
  cause, re-render, and re-check; do not deliver a loop that fails
  its own verification.

## Honest limits

- A perfect loop is a constraint on everything in the scene, not just
  the camera. A scene with smoke, fire, or a long fluid simulation
  usually cannot loop perfectly, because the simulation state at the
  loop point will not match its start state. Say so early if the
  person asks for a looping fire or smoke shot, and suggest a short
  loop of a small, contained effect instead.
- The frame comparison catches a jump in the picture, but it cannot
  catch a jump in speed. The looped playback check is the only test
  for that, and it needs a human eye. Ask the person to watch the
  join themselves before calling the clip done.
- Some mismatches are hard to fix without rebuilding the motion. If
  an armature action or a simulation cannot be made cyclic in a
  reasonable time, say so and suggest shortening the loop to the
  motion's natural period, or dropping the offending element, rather
  than shipping a loop with a known jump.
