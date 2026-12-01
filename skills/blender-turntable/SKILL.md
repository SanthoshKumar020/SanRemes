---
name: blender-turntable
description: "Orbit a product or object a full 360 degrees on a level circular camera path, one even revolution over the clip, so the first and last frames match and the clip loops."
---

# Turntable

A clean 360 degree orbit around one object, at a constant radius and
height, with even angular speed. The camera goes all the way round and
comes back to where it started, so the clip loops without a visible cut.
Use it for product showcases, model reviews, and any shot where the
viewer should see every side of one thing.

## When to use this skill

- The person wants a turntable, a 360 spin, a product orbit, or a
  looping showcase of a single object.
- The object stays still and the camera does the moving. If the subject
  itself also moves, use `blender-dynamic-loop` instead.
- If the orbit must also close in or pull away while it turns, use
  `blender-dolly-rotate` instead.

## Prerequisites

- Blender is open on the person's Windows laptop, with the MCP for
  Blender addon server running. The MCP server is started with
  `uvx mcp-for-blender` and talks over a TCP socket on localhost, port
  9876 by default.
- The scene is saved. Save the .blend file before running any code
  through the MCP server, because `execute_code` runs arbitrary Python
  inside Blender.
- The target object is in the scene and roughly upright. The render
  defaults for this pack are Eevee, 1920x1080, 24 fps, PNG sequence
  output. On Blender 4.2 and later the Eevee engine id is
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
2. **Pick the target object.** List the scene contents and confirm the
   exact object name. Do not guess a name:
   ```json
   {"type": "list_scene_items", "params": {"query": "", "limit": 50}}
   ```
   If the name is ambiguous, ask the person which object is the
   product. Note its dimensions, because the orbit radius comes from
   them, not from a fixed number.
3. **Set the orbit from the bounding box.** The radius must clear the
   widest part of the object with room to spare. A good starting point
   is radius equal to the largest horizontal dimension of the object
   multiplied by 2.5, and camera height equal to the centre of the
   object plus one quarter of its height. The snippet below finds the
   centre from the bounding box, creates an empty there, and puts a
   camera on the orbit:
   ```python
   import bpy
   from mathutils import Vector
   target = bpy.data.objects["Product"]
   corners = [target.matrix_world @ Vector(c) for c in target.bound_box]
   centre = sum(corners, Vector()) / 8
   size = max(target.dimensions.x, target.dimensions.y)
   radius = size * 2.5
   bpy.ops.object.empty_add(type="PLAIN_AXES", location=centre)
   pivot = bpy.context.active_object
   pivot.name = "Turntable_Pivot"
   bpy.ops.object.camera_add(location=(centre.x + radius, centre.y, centre.z + target.dimensions.z * 0.25))
   cam = bpy.context.active_object
   cam.name = "Turntable_Camera"
   cam.data.lens = 50
   cam.parent = pivot
   track = cam.constraints.new(type="TRACK_TO")
   track.target = pivot
   track.track_axis = "TRACK_NEGATIVE_Z"
   track.up_axis = "UP_Y"
   bpy.context.scene.camera = cam
   ```
   Replace `"Product"` with the real object name from step 2. The
   Track To constraint keeps the camera aimed at the centre of the
   object for the whole revolution, and parenting the camera to the
   pivot means rotating the pivot orbits the camera.
4. **Keep the horizon level.** The pivot empty must have zero rotation
   on X and Y, and the camera height must not change during the move.
   If the object itself is tilted, level the object or level the pivot,
   never tilt the camera to compensate. A tilted orbit reads as a
   mistake, not a style choice.
5. **Keyframe one full revolution.** Default length is 240 frames, 10
   seconds at 24 fps. Rotate the pivot 360 degrees around Z from frame
   0 to frame 239, and set the interpolation to linear so the angular
   speed is constant. Frame 240 would be identical to frame 0, so the
   rendered range stops at 239:
   ```python
   import bpy
   import math
   pivot = bpy.data.objects["Turntable_Pivot"]
   scene = bpy.context.scene
   scene.frame_start = 0
   scene.frame_end = 239
   pivot.rotation_euler = (0, 0, 0)
   pivot.keyframe_insert(data_path="rotation_euler", frame=0)
   pivot.rotation_euler = (0, 0, math.radians(360))
   pivot.keyframe_insert(data_path="rotation_euler", frame=239)
   for fcurve in pivot.animation_data.action.fcurves:
       for point in fcurve.keyframe_points:
           point.interpolation = "LINEAR"
   ```
   Linear interpolation matters here: the default Bezier easing would
   make the turntable slow down at the start and end, and the loop
   point would feel like a hesitation.
6. **Set the render settings.** Eevee, 1920x1080, 24 fps, PNG frames
   into a folder of their own:
   ```python
   import bpy
   scene = bpy.context.scene
   scene.render.engine = "BLENDER_EEVEE_NEXT"
   scene.render.resolution_x = 1920
   scene.render.resolution_y = 1080
   scene.render.fps = 24
   scene.render.image_settings.file_format = "PNG"
   scene.render.filepath = "C:/renders/turntable/frame_"
   ```
   Use `BLENDER_EEVEE` instead of `BLENDER_EEVEE_NEXT` on Blender
   versions before 4.2. The output folder must exist before rendering.
7. **Render the sequence.** Run the render through `execute_code`:
   ```python
   import bpy
   bpy.ops.render.render(animation=True)
   ```
   On a CPU-only laptop this is the slow step. Eevee keeps it
   practical; do not switch to Cycles for a turntable unless the
   person explicitly asks for it.
8. **Encode a shareable clip.** From the frames folder:
   ```bash
   ffmpeg -framerate 24 -i frame_%04d.png -c:v libx264 -pix_fmt yuv420p out.mp4
   ```
   For a version with transparency, enable Film then Transparent in
   the render settings before rendering and encode with ProRes 4444:
   ```bash
   ffmpeg -framerate 24 -i frame_%04d.png -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le out.mov
   ```
   Full encoding options live in the `ffmpeg` skill. If the product
   needs an advert look first, polish it with `blender-product-polish`
   before setting up the orbit.

## Check it worked

- Take a viewport screenshot at the start and near the middle of the
  move and confirm the object stays centred and fully in frame:
  ```json
  {"type": "get_viewport_screenshot", "params": {}}
  ```
  Move the playhead by setting the scene frame through `execute_code`
  before each screenshot.
- Confirm 240 PNG files exist in the output folder and that the first
  and last frames show the object from the same angle.
- Play the encoded mp4 on loop. The cut from the end back to the start
  must be invisible. If there is a jump, the pivot rotation at the
  last frame is not exactly 360 degrees, or the frame range includes
  frame 240 as well as frame 0.

## Honest limits

- A turntable shows the object, not a story. It will not hide a weak
  model, bad materials, or messy topology; polish those first with
  `blender-product-polish`.
- Very tall or very wide objects need a larger radius than the default
  multiplier gives. If any part of the object leaves the frame
  mid-orbit, increase the radius and re-check; do not shrink the
  object to fit the camera.
- The camera never changes height or focal length in this move. That
  is the point of the shot, but it also means a turntable can feel
  flat over a long clip. Ten seconds is the default for a reason.
