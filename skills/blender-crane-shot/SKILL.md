---
name: blender-crane-shot
description: "Rise or lower the camera smoothly over a subject while looking down at it, with a slight forward drift and eased start and stop, plus a jib-style rise-and-tilt variant."
---

# Crane Shot

A vertical camera move: the camera rises smoothly over a subject, or
descends toward it, while looking down at it. A slight forward drift
keeps the shot from feeling like an elevator ride, and the move eases
in and out so it starts and stops gently. The subject stays in frame
throughout because the camera tracks it.

## When to use this skill

- The person wants a crane shot, a rising reveal, a top-down descent,
  a jib move, or a shot that starts close and low and ends high and
  wide.
- The subject stays still and the camera travels mostly vertically.
  For a horizontal orbit, use `blender-turntable`. For a straight
  push-in, use `blender-slow-zoom`. For a move that circles while it
  closes in, use `blender-dolly-rotate`.
- A rising crane is the classic way to reveal a scene: start tight on
  the subject, end wide on the world around it.

## Prerequisites

- Blender is open on the person's Windows laptop, with the MCP for
  Blender addon server running. The MCP server is started with
  `uvx mcp-for-blender` and talks over a TCP socket on localhost, port
  9876 by default.
- The scene is saved. Save the .blend file before running any code
  through the MCP server, because `execute_code` runs arbitrary Python
  inside Blender.
- The start height, end height, and forward drift are known. The
  camera needs clear air above the subject for the whole rise; check
  for ceilings, overhangs, and tall objects before keyframing.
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
2. **Pick the target and confirm the framing.** List the scene contents
   and confirm the exact object name. Do not guess a name:
   ```json
   {"type": "list_scene_items", "params": {"query": "", "limit": 50}}
   ```
   Then take a viewport screenshot and confirm the subject is framed
   the way the person wants it at the start of the move:
   ```json
   {"type": "get_viewport_screenshot", "params": {}}
   ```
3. **Set up the camera and the aim point.** Put an empty at the
   subject's centre, add a camera low and fairly close, and give the
   camera a Track To constraint aimed at the empty so the subject
   stays in frame as the camera climbs:
   ```python
   import bpy
   from mathutils import Vector
   target = bpy.data.objects["Product"]
   corners = [target.matrix_world @ Vector(c) for c in target.bound_box]
   centre = sum(corners, Vector()) / 8
   size = max(target.dimensions.x, target.dimensions.y, target.dimensions.z)
   bpy.ops.object.empty_add(type="PLAIN_AXES", location=centre)
   aim = bpy.context.active_object
   aim.name = "Crane_Aim"
   bpy.ops.object.camera_add(location=(centre.x, centre.y - size * 2.0, centre.z + size * 0.5))
   cam = bpy.context.active_object
   cam.name = "Crane_Camera"
   cam.data.lens = 50
   track = cam.constraints.new(type="TRACK_TO")
   track.target = aim
   track.track_axis = "TRACK_NEGATIVE_Z"
   track.up_axis = "UP_Y"
   bpy.context.scene.camera = cam
   ```
   Replace `"Product"` with the real object name from step 2. The
   camera starts half a subject-height above the subject's centre and
   two subject-sizes back. That low start is what makes the rise feel
   like a reveal rather than a slow zoom-out.
4. **Plan the rise and the drift.** The end height should be high
   enough to show the surroundings, typically three to five times the
   subject's height above the subject's centre, and the camera should
   drift forward by roughly one subject-size over the whole move so
   the shot gains a gentle push as well as a rise. Check the end
   position against the scene: nothing may sit between the camera and
   the subject at the top of the move, and the camera must not rise
   through a ceiling or a roof.
5. **Keyframe the rise with eased start and stop.** Default length is
   240 frames, 10 seconds at 24 fps. Keyframe the camera location at
   the start and at the end, and set both keyframes to sine
   interpolation so the move accelerates gently out of the start and
   settles gently into the end. A linear rise feels like a lift; an
   abrupt stop feels like the crane hit its limit:
   ```python
   import bpy
   cam = bpy.data.objects["Crane_Camera"]
   scene = bpy.context.scene
   scene.frame_start = 0
   scene.frame_end = 239
   start_loc = cam.location.copy()
   end_loc = (start_loc.x, start_loc.y + 1.5, start_loc.z + 4.0)
   cam.location = start_loc
   cam.keyframe_insert(data_path="location", frame=0)
   cam.location = end_loc
   cam.keyframe_insert(data_path="location", frame=239)
   for fcurve in cam.animation_data.action.fcurves:
       for point in fcurve.keyframe_points:
           point.interpolation = "SINE"
   ```
   The example rises 4 metres and drifts 1.5 metres forward. Scale
   those numbers to the subject: for a small product, a rise of a few
   tens of centimetres is plenty; for a building, it is metres. Check
   the end frame with a viewport screenshot before rendering, and
   confirm the subject is still in frame and the horizon is level.
6. **Jib-style variant: rise and tilt down.** For a jib feel, the
   camera rises and tilts down at the same time instead of tracking
   the subject. Remove the Track To constraint, point the camera at
   the subject at the start, and keyframe its X rotation so it tilts
   further down as it climbs:
   ```python
   import bpy
   import math
   cam = bpy.data.objects["Crane_Camera"]
   for c in list(cam.constraints):
       if c.type == "TRACK_TO":
           cam.constraints.remove(c)
   cam.rotation_euler = (math.radians(80), 0, 0)
   cam.keyframe_insert(data_path="rotation_euler", frame=0)
   cam.rotation_euler = (math.radians(55), 0, 0)
   cam.keyframe_insert(data_path="rotation_euler", frame=239)
   for fcurve in cam.animation_data.action.fcurves:
       for point in fcurve.keyframe_points:
           point.interpolation = "SINE"
   ```
   The exact angles depend on the camera position, so set them by
   looking at the viewport, not by trusting the numbers above. The
   risk with this variant is that the subject slides out of the bottom
   of the frame if the tilt is too slow, or the shot ends staring at
   the ground if it is too fast. Check the middle and end frames
   before rendering.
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
   scene.render.filepath = "C:/renders/crane/frame_"
   ```
   Use `BLENDER_EEVEE` instead of `BLENDER_EEVEE_NEXT` on Blender
   versions before 4.2. The output folder must exist before rendering.
8. **Render and encode.** Render the sequence, then encode a
   shareable clip:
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

- Take viewport screenshots at the first, middle, and last frames. The subject must stay in frame in all three, and the horizon must stay level. In the standard version the subject stays near the centre; in the jib variant it drifts toward the lower part of the frame as the camera tilts down, but it must never leave the frame.
- Watch the encoded clip. The rise should start slowly, move steadily, and stop softly. If it starts with a jerk or stops dead, the keyframe interpolation is still linear or constant instead of sine.
- Confirm the camera never passes through a ceiling, a roof, or a tall object. If the top of the move clips through anything, lower the end height and re-check.

## Honest limits

- A crane shot needs headroom in the scene. In a low-ceiling interior there may only be a metre of rise available, which is not enough for a reveal; in that case a slow pull-back with `blender-slow-zoom` usually works better.
- The Track To version keeps the subject centred, which is safe but can feel static at the top of the move. The jib variant is livelier but easier to get wrong, so check its frames before committing to a full render.
- A crane that rises too far turns into a top-down map view. If the person wants to end looking straight down, say so up front and plan the end framing as a top-down shot rather than letting the rise drift into one by accident.
