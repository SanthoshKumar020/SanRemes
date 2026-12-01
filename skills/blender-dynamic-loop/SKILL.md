---
name: blender-dynamic-loop
description: "Loop a clip in which the subject itself moves, matching the subject's motion cycle and the camera move to one shared period so the clip repeats without a jump."
---

# Dynamic Loop

A looping clip where the subject moves, not just the camera. The
subject turns, bobs, or walks through one full motion cycle while the
camera makes its own move, and both share one period: the loop length.
When the clip repeats, the subject and the camera are both exactly
where they started, so the repeat is invisible. Use it for idle
animations, floating products, spinning characters, and any looping
shot that needs life in it.

## When to use this skill

- The person wants a looping clip with a moving subject: a product
  that spins and bobs, a character idling, a creature hovering, a
  walk cycle on the spot.
- The camera may move as well, but the subject's motion is the point
  of the shot. If only the camera moves and the subject stays still,
  use `blender-turntable` instead.
- If the loop must be guaranteed seamless and every animated property
  needs auditing, finish with `blender-perfect-loop`.

## Prerequisites

- Blender is open on the person's Windows laptop, with the MCP for
  Blender addon server running. The MCP server is started with
  `uvx mcp-for-blender` and talks over a TCP socket on localhost, port
  9876 by default.
- The scene is saved. Save the .blend file before running any code
  through the MCP server, because `execute_code` runs arbitrary Python
  inside Blender.
- The subject's motion cycle is known, or can be kept simple: a spin,
  a bob, or both. A walk cycle needs an existing rigged armature with
  a cyclic action; this skill does not build a walk cycle from
  scratch.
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
2. **Pick the subject and the loop length.** List the scene contents
   and confirm the exact object name. Do not guess a name:
   ```json
   {"type": "list_scene_items", "params": {"query": "", "limit": 50}}
   ```
   Choose the loop length first, because everything else is built to
   fit it. Default is 120 frames, 5 seconds at 24 fps. Short loops
   repeat often and show mistakes quickly; long loops hide mistakes
   but cost more render time on a CPU-only laptop. The rendered range
   is frames 0 to N minus 1, because frame N is identical to frame 0
   and rendering it would put a duplicate frame at the join.
3. **Animate the subject's spin.** One full turn over the loop, at a
   constant speed, so the last rendered frame is one step short of a
   full turn and the next frame, the loop point, completes it:
   ```python
   import bpy
   import math
   subject = bpy.data.objects["Product"]
   scene = bpy.context.scene
   scene.frame_start = 0
   scene.frame_end = 119
   subject.rotation_euler = (0, 0, 0)
   subject.keyframe_insert(data_path="rotation_euler", frame=0)
   subject.rotation_euler = (0, 0, math.radians(360))
   subject.keyframe_insert(data_path="rotation_euler", frame=120)
   for fcurve in subject.animation_data.action.fcurves:
       for point in fcurve.keyframe_points:
           point.interpolation = "LINEAR"
   ```
   Replace `"Product"` with the real object name from step 2. The
   keyframe sits at frame 120, the loop point, even though the render
   stops at 119. Linear interpolation is correct here: a spin that
   eases would slow down at the join and the loop would stutter. Note
   that the spin rotates around the object's own origin, so move the
   origin to the centre of the object first if it is not already
   there.
4. **Add a bob on the same period.** A small up-and-down movement
   makes the subject feel alive instead of mechanical. Keyframe the
   height at four points across the loop so it rises and falls once,
   with sine interpolation for a smooth, weightless feel:
   ```python
   import bpy
   subject = bpy.data.objects["Product"]
   base_z = subject.location.z
   subject.location.z = base_z
   subject.keyframe_insert(data_path="location", frame=0)
   subject.location.z = base_z + 0.15
   subject.keyframe_insert(data_path="location", frame=30)
   subject.location.z = base_z
   subject.keyframe_insert(data_path="location", frame=60)
   subject.location.z = base_z - 0.15
   subject.keyframe_insert(data_path="location", frame=90)
   subject.location.z = base_z
   subject.keyframe_insert(data_path="location", frame=120)
   for fcurve in subject.animation_data.action.fcurves:
       if fcurve.data_path == "location":
           for point in fcurve.keyframe_points:
               point.interpolation = "SINE"
   ```
   The bob height of 0.15 metres suits a product around a metre tall;
   scale it to the subject, and keep it small enough that the subject
   never leaves the frame or intersects the ground. The bob keyframes
   live on the location curves, the spin keyframes on the rotation
   curves, so set the interpolation per curve: sine for the bob,
   linear for the spin. Do not set every curve to one interpolation
   type or one of the two motions will be wrong.
5. **Move the camera on the same period.** A slow orbit that
   completes a fraction of a turn over the loop works well: a quarter
   turn over 120 frames is gentle and keeps the subject readable. Set
   it up the same way as `blender-turntable`, an empty pivot at the
   subject's centre with the camera parented to it and tracking it,
   but keyframe the pivot rotation from 0 to 90 degrees over frames 0
   to 120 with linear interpolation. The camera move and the subject
   move share the period, so they both return to their start values
   at frame 120. A camera move that runs on a different period, for
   example a 240 frame orbit inside a 120 frame loop, will jump when
   the clip repeats.
6. **Walk-cycle placeholder.** If the subject is a character, a
   walk-in-place cycle can stand in for real locomotion: the armature
   walks on the spot while the world or the camera suggests travel.
   The cycle's action must be exactly the loop length, with its first
   and last poses identical, and the stride must match the bob of the
   body or the feet will slide. This skill only places and times an
   existing cycle; building or fixing a walk cycle is a rigging job,
   not a camera job. Confirm the cycle length with the person before
   rendering, because a 96 frame cycle inside a 120 frame loop will
   jump at the join.
7. **Set the render settings.** Eevee, 1920x1080, 24 fps, PNG frames
   into a folder of their own:
   ```python
   import bpy
   scene = bpy.context.scene
   scene.render.engine = "BLENDER_EEVEE_NEXT"
   scene.render.resolution_x = 1920
   scene.render.resolution_y = 1080
   scene.render.fps = 24
   scene.render.image_settings.file_format = "PNG"
   scene.render.filepath = "C:/renders/dynamic_loop/frame_"
   ```
   Use `BLENDER_EEVEE` instead of `BLENDER_EEVEE_NEXT` on Blender
   versions before 4.2. The output folder must exist before rendering.
8. **Render and encode.** Render frames 0 to 119, then encode:
   ```python
   import bpy
   bpy.ops.render.render(animation=True)
   ```
   ```bash
   ffmpeg -framerate 24 -i frame_%04d.png -c:v libx264 -pix_fmt yuv420p out.mp4
   ```
   Full encoding options, including ProRes with alpha, live in the
   `ffmpeg` skill. If the subject is a product that needs an advert
   look first, polish it with `blender-product-polish` before setting
   up the move.

## Check it worked

- Render the first and last frames and compare them. The last frame,
  119, should look one small step short of the first frame, not
  identical to it and not far from it. If frame 119 and frame 0 look
  the same, the spin was keyframed to end at 119 instead of 120 and
  the loop will pause at the join. If they look far apart, the motion
  period does not match the loop length.
- Play the encoded clip on loop three times. The join must be
  invisible: no jump in the spin, no jump in the bob, no jump in the
  camera. A jump in only one of them means that motion has the wrong
  period or the wrong interpolation.
- Confirm the subject never intersects the ground or leaves the frame
  at the top or bottom of the bob.

## Honest limits

- Two motions sharing one period is the whole trick, and it is easy to
  break by accident. Any extra animated property, a light, a material,
  a second object, that does not return to its start value at the
  loop point will jump. Audit those with `blender-perfect-loop`.
- A walk cycle that is not exactly the loop length will not loop,
  however good it looks on its own. Do not stretch a cycle to fit by
  scaling its keyframes unless the person accepts the changed timing.
- A bob plus a spin plus a camera orbit is a lot of movement for a
  5 second clip. If the result feels busy, drop the camera move first
  and keep the subject moving; the subject is the point of the shot.
