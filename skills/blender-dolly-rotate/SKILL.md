---
name: blender-dolly-rotate
description: "Move a camera along an arc while dollying in or out at the same time, keeping the subject centred with a Track To constraint, so the orbit and the radius change ease together."
---

# Dolly Rotate

A combined move: the camera circles the subject and closes in, or
pulls away, at the same time. The orbit and the radius change happen
together over the same frames, with the same easing, so the shot feels
like one smooth move instead of two moves stitched together. The
subject stays centred throughout because the camera tracks it.

## When to use this skill

- The person wants an arc shot, an orbit that closes in, a circling
  pull-back, or a hero reveal that moves around the subject while
  getting nearer.
- For a pure orbit at a fixed radius, use `blender-turntable`. For a
  straight push-in with no circling, use `blender-slow-zoom`. For a
  vertical move, use `blender-crane-shot`.
- Use this skill when the reveal matters: the viewer sees a new side
  of the subject and a closer view of it in the same shot.

## Prerequisites

- Blender is open on the person's Windows laptop, with the MCP for
  Blender addon server running. The MCP server is started with
  `uvx mcp-for-blender` and talks over a TCP socket on localhost, port
  9876 by default.
- The scene is saved. Save the .blend file before running any code
  through the MCP server, because `execute_code` runs arbitrary Python
  inside Blender.
- The subject, the starting radius, the ending radius, and the amount
  of turn are known. A good default is a quarter turn, 90 degrees, over
  10 seconds; a half turn, 180 degrees, is the most this move should
  attempt in one clip.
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
2. **Pick the target and measure it.** List the scene contents and
   confirm the exact object name. Do not guess a name:
   ```json
   {"type": "list_scene_items", "params": {"query": "", "limit": 50}}
   ```
   Note the object's largest horizontal dimension. Both radii in this
   move are derived from it, and the smallest radius decides whether
   the camera clears the object.
3. **Build the arc as a circular path.** Create a Bezier circle centred
   on the subject, at the camera's height, with a radius equal to the
   starting distance. The camera follows this path while the path
   itself shrinks or grows, which is what changes the radius:
   ```python
   import bpy
   from mathutils import Vector
   target = bpy.data.objects["Product"]
   corners = [target.matrix_world @ Vector(c) for c in target.bound_box]
   centre = sum(corners, Vector()) / 8
   size = max(target.dimensions.x, target.dimensions.y)
   start_radius = size * 3.0
   bpy.ops.curve.primitive_bezier_circle_add(radius=start_radius, location=(centre.x, centre.y, centre.z + target.dimensions.z * 0.3))
   path = bpy.context.active_object
   path.name = "DollyRotate_Path"
   bpy.ops.object.empty_add(type="PLAIN_AXES", location=centre)
   aim = bpy.context.active_object
   aim.name = "DollyRotate_Aim"
   bpy.ops.object.camera_add(location=(centre.x + start_radius, centre.y, centre.z + target.dimensions.z * 0.3))
   cam = bpy.context.active_object
   cam.name = "DollyRotate_Camera"
   cam.data.lens = 50
   track = cam.constraints.new(type="TRACK_TO")
   track.target = aim
   track.track_axis = "TRACK_NEGATIVE_Z"
   track.up_axis = "UP_Y"
   follow = cam.constraints.new(type="FOLLOW_PATH")
   follow.target = path
   follow.use_curve_follow = True
   bpy.context.scene.camera = cam
   ```
   Replace `"Product"` with the real object name from step 2. The
   Follow Path constraint carries the camera along the circle; the
   Track To constraint keeps it aimed at the subject.
4. **Plan the radius change before keyframing anything.** The ending
   radius must stay outside the subject with a clear margin. A safe
   rule is that the smallest radius is never less than the subject's
   largest horizontal half-dimension plus half a metre, and never less
   than half the starting radius. Write the two radii down and check
   them against the scene: a radius that clips through the object, a
   wall, or a piece of furniture ruins the shot and is easy to miss
   until render time. If the path would pass through anything, raise
   the camera height, shrink the turn, or pick a different start
   angle.
5. **Keyframe the orbit and the radius together.** Default length is
   240 frames, 10 seconds at 24 fps. The Follow Path offset goes from
   0 to the fraction of the circle being travelled, and the path
   object scales from 1.0 to the ratio of end radius over start
   radius. Both use sine interpolation so the rotation and the dolly
   ease together and arrive together:
   ```python
   import bpy
   cam = bpy.data.objects["DollyRotate_Camera"]
   path = bpy.data.objects["DollyRotate_Path"]
   scene = bpy.context.scene
   scene.frame_start = 0
   scene.frame_end = 239
   turn_fraction = 0.25
   end_scale = 0.6
   follow = [c for c in cam.constraints if c.type == "FOLLOW_PATH"][0]
   follow.offset_factor = 0.0
   follow.keyframe_insert(data_path="offset_factor", frame=0)
   follow.offset_factor = turn_fraction
   follow.keyframe_insert(data_path="offset_factor", frame=239)
   path.scale = (1.0, 1.0, 1.0)
   path.keyframe_insert(data_path="scale", frame=0)
   path.scale = (end_scale, end_scale, 1.0)
   path.keyframe_insert(data_path="scale", frame=239)
   for obj in (cam, path):
       for fcurve in obj.animation_data.action.fcurves:
           for point in fcurve.keyframe_points:
               point.interpolation = "SINE"
   ```
   The example travels a quarter of the circle while the radius
   shrinks to 60 percent of where it started. Change `turn_fraction`
   and `end_scale` to taste, but keep both keyframe pairs on the same
   frames with the same interpolation, or the two halves of the move
   will drift out of sync.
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
   scene.render.filepath = "C:/renders/dolly_rotate/frame_"
   ```
   Use `BLENDER_EEVEE` instead of `BLENDER_EEVEE_NEXT` on Blender
   versions before 4.2. The output folder must exist before rendering.
7. **Render and encode.** Render the sequence, then encode a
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

- Take viewport screenshots at the first, middle, and last frames.
  The subject must stay centred and fully in frame in all three, and
  the background must slide past at a steady, slowing pace rather
  than jumping.
- Scrub the middle of the clip and look at the gap between the camera
  and the subject. The camera must never touch or pass through the
  subject or any other object. If it does, the end radius was too
  small or the path crosses something the plan missed.
- Watch the encoded clip. The turn and the closing-in must feel like
  one move. If the orbit seems to finish before the dolly, or the
  dolly finishes first, the two keyframe pairs do not share the same
  frames or the same interpolation.

## Honest limits

- Scaling the path object scales the whole circle, including its
  height offset, so keep the path scale Z at 1.0 and only scale X and
  Y. Scaling Z would tilt the orbit out of level.
- This move is harder to judge than a plain turntable, because the
  camera distance changes while the angle changes. Always check the
  last frame before rendering: it is the frame most likely to be too
  close, too cropped, or inside something.
- A half turn or more in 10 seconds can feel rushed while the radius
  is also changing. If the person wants a big turn and a big dolly,
  suggest a longer clip or split it into two shots rather than
  forcing both into 240 frames.
