---
name: blender-slow-zoom
description: "Push a camera slowly toward a subject, or pull it away, with eased keyframes and a fixed 50 mm focal length so the move reads as a dolly rather than a lens zoom."
---

# Slow Zoom

A slow, steady push-in toward a subject, or a pull-out away from it.
The camera physically moves through space while the focal length stays
fixed at 50 mm, so the shot reads as a dolly move with real parallax
rather than a lens zoom. The speed eases in and out: it starts gently,
settles into its pace, and arrives softly instead of stopping dead.

## When to use this skill

- The person wants a slow push-in, a pull-back reveal, a cinematic
  zoom on a product, a face, or a detail.
- The subject stays still and the camera travels in a straight line
  toward it or away from it. For a move that also circles the subject,
  use `blender-dolly-rotate`. For a vertical move, use
  `blender-crane-shot`.
- If the shot needs a vertigo effect where the subject stays the same
  size while the background stretches, see the focal-length variant in
  step 6. That is a different look and should be asked for, not
  assumed.

## Prerequisites

- Blender is open on the person's Windows laptop, with the MCP for
  Blender addon server running. The MCP server is started with
  `uvx mcp-for-blender` and talks over a TCP socket on localhost, port
  9876 by default.
- The scene is saved. Save the .blend file before running any code
  through the MCP server, because `execute_code` runs arbitrary Python
  inside Blender.
- The subject and a clear line of approach are known. The camera needs
  an unobstructed straight path to the subject; if furniture, a wall,
  or another object sits on that line, move it or pick a different
  approach angle first.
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
   subject's centre, add a camera, and give the camera a Track To
   constraint aimed at the empty so the subject stays centred while
   the camera travels:
   ```python
   import bpy
   from mathutils import Vector
   target = bpy.data.objects["Product"]
   corners = [target.matrix_world @ Vector(c) for c in target.bound_box]
   centre = sum(corners, Vector()) / 8
   bpy.ops.object.empty_add(type="PLAIN_AXES", location=centre)
   aim = bpy.context.active_object
   aim.name = "Zoom_Aim"
   size = max(target.dimensions.x, target.dimensions.y, target.dimensions.z)
   start_dist = size * 4.0
   bpy.ops.object.camera_add(location=(centre.x, centre.y - start_dist, centre.z + size * 0.3))
   cam = bpy.context.active_object
   cam.name = "Zoom_Camera"
   cam.data.lens = 50
   track = cam.constraints.new(type="TRACK_TO")
   track.target = aim
   track.track_axis = "TRACK_NEGATIVE_Z"
   track.up_axis = "UP_Y"
   bpy.context.scene.camera = cam
   ```
   Replace `"Product"` with the real object name from step 2. The
   starting distance is four times the subject's largest dimension;
   adjust it until the start frame looks right, and keep the camera
   slightly above centre height so the shot looks down on the subject
   a little rather than staring straight at its middle.
4. **Choose the direction and the end distance.** A push-in ends
   closer than it starts; a pull-out ends further away. A good
   push-in ends at roughly half the starting distance, close enough
   that the subject fills the frame without any part of it being
   cropped. Never plan an end position inside the subject, and never
   let the camera pass through another object on the way. Work out
   the end position by moving along the line from the camera to the
   aim point, not by typing in a guessed location.
5. **Keyframe the move with eased speed.** Default length is 240
   frames, 10 seconds at 24 fps. Keyframe the camera location at the
   start and at the end, and set both keyframes to sine interpolation
   so the speed eases in and out instead of running at a constant
   rate. Linear speed feels mechanical on a push-in; a sudden stop
   feels like the camera hit something:
   ```python
   import bpy
   from mathutils import Vector
   cam = bpy.data.objects["Zoom_Camera"]
   aim = bpy.data.objects["Zoom_Aim"]
   scene = bpy.context.scene
   scene.frame_start = 0
   scene.frame_end = 239
   direction = (aim.location - cam.location).normalized()
   start_loc = cam.location.copy()
   end_loc = aim.location - direction * (start_loc - aim.location).length * 0.5
   cam.location = start_loc
   cam.keyframe_insert(data_path="location", frame=0)
   cam.location = end_loc
   cam.keyframe_insert(data_path="location", frame=239)
   for fcurve in cam.animation_data.action.fcurves:
       for point in fcurve.keyframe_points:
           point.interpolation = "SINE"
   ```
   The end distance here is half the start distance. Change the 0.5
   factor to taste, but keep the end position outside the subject and
   outside every other object. Check the end frame with a viewport
   screenshot before rendering.
6. **Focal-length variant, only when asked for.** For a subtle
   vertigo-free push, keep the dolly exactly as above and also ease
   the focal length a little, for example from 50 mm down to 35 mm
   across the same frames, with sine interpolation on the lens
   keyframes. The background widens slightly while the subject holds
   its size, which adds depth without the seasick feel of a true
   dolly zoom. Do not animate the focal length on its own and call it
   a dolly: a lens-only zoom has no parallax and looks flat.
   ```python
   import bpy
   cam = bpy.data.objects["Zoom_Camera"]
   cam.data.lens = 50
   cam.data.keyframe_insert(data_path="lens", frame=0)
   cam.data.lens = 35
   cam.data.keyframe_insert(data_path="lens", frame=239)
   for fcurve in cam.data.animation_data.action.fcurves:
       for point in fcurve.keyframe_points:
           point.interpolation = "SINE"
   ```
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
   scene.render.filepath = "C:/renders/slow_zoom/frame_"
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

- Take viewport screenshots at the first, middle, and last frames and confirm the subject stays centred, stays fully in frame, and grows smoothly in the frame without any sudden jump.
- Watch the encoded clip. The speed should feel slow at the very start, steady in the middle, and gentle at the end. If the move feels like it starts or stops abruptly, the keyframe interpolation is still linear or constant instead of sine.
- Confirm the focal length reads 50 mm at both ends unless the step 6 variant was used. A focal length that drifted by accident changes the whole feel of the shot.

## Honest limits

- A slow push-in only works if the subject is worth looking at up close. At the end of the move the camera is twice as near as at the start, so rough materials, low-resolution textures, and modelling shortcuts all become visible. Polish first if the close-up matters.
- The move is a straight line. If the approach path crosses another object, the camera will pass through it; there is no automatic collision avoidance. Pick a clear line or use `blender-dolly-rotate` to arc around the obstruction.
- Ten seconds is long for a single push-in. For a short advert or a social clip, a 5 second version over 120 frames often lands better. Shorten the frame range rather than speeding up the same keyframes.
