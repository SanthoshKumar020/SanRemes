---
name: blender-toolkit
description: "Shared Blender Studio helpers: connect to Blender over MCP, keep the scene clean, set up Eevee renders, fix geometry and materials by script, retarget Mixamo animation honestly, and encode the result."
---

# Blender Toolkit

The shared helpers every other Blender Studio skill relies on. Use this skill first in any Blender task, then follow the task-specific skill. Defaults are chosen for the person's own Windows laptop (CPU-only Ryzen 3, 7.2 GB RAM, no GPU): Eevee, 1920x1080, 24 fps, PNG sequence output.

## When to use this skill

- Any Blender task: connecting, checking the scene, rendering, modelling, materials, Mixamo animation, or encoding frames to video.
- When another Blender Studio skill says "see blender-toolkit" instead of repeating a step.
- When a Blender step fails and you need the standard check before trying anything unusual.

## Prerequisites

Blender is open on the person's Windows laptop with the "MCP for Blender" addon installed and its server running (the addon server starts when Blender opens), and the scene is saved as a .blend file before any script runs. SanRemes has the MCP server configured (Plugins, MCP servers, Add server): a stdio server with command `uvx` and args `["mcp-for-blender"]`. The server talks to Blender over a TCP socket on localhost, default port 9876 (overridden by `BLENDER_PORT` and `BLENDER_HOST`). Addon protocol version 17.

## How commands work

Every MCP call is one JSON object: `{"type": "<command>", "params": {...}}`. Success replies look like `{"status": "success", "result": ...}`; failures like `{"status": "error", "message": "..."}`. Blender Python runs through `execute_code` with a `code` param; `bpy` is already in scope, and the reply is `{"executed": true, "result": "<captured stdout>"}`. A Python error comes back as JSON with `exception_type`, `message`, and `traceback`. Safety rules for `execute_code`: it runs arbitrary Python inside Blender. Save the .blend file before running code, never run code that deletes files or touches anything outside the scene, and never run code the person did not ask for. Factory-reset code is blocked by the addon. `sys.exit()` does not quit Blender.

## 1. Connect and health-check

Run these at the start of every Blender task. If any fails, stop and fix the connection before doing scene work. `ping` expects `{"pong": true}`; a timeout or refusal means the addon server is not running, so the person needs to check the addon is enabled and restart Blender. `get_addon_info` expects addon details such as its version; if it errors, do not guess why, since `ping` plus `get_scene_info` are enough to prove the link works, so continue with those and note the gap. `get_scene_info` expects the scene name, objects, and render settings; if the scene is empty or is not the one the person meant, stop and ask which .blend file they want open.

```json
{"type": "ping", "params": {}}
{"type": "get_addon_info", "params": {}}
{"type": "get_scene_info", "params": {}}
```

Find a specific object with `list_scene_items` (`{"type": "list_scene_items", "params": {"query": "chair", "limit": 20}}`), inspect one object with `get_object_info` (`{"type": "get_object_info", "params": {"name": "Chair"}}`), and check the result visually with `get_viewport_screenshot` instead of assuming a script did what you meant. For anything the MCP commands cannot express, look up the exact Blender Python call first with `bpy_api_lookup` (`{"type": "bpy_api_lookup", "params": {"query": "bpy.ops.mesh.primitive_cube_add"}}`).

## 2. Scene hygiene

Do this before modelling, animating, or rendering. Save first, then run one script that sets the boring things right so later steps can assume them. Name objects so they can be found later (`Chair_01` beats `Cube.003`); export and render steps depend on it. Apply transforms on any object you moved, rotated, or scaled, so scale reads 1, 1, 1 and rotation reads 0: unapplied scale is the most common cause of wrong-looking bevels, booleans, and exports. Set the frame range and fps to match the shot before animating: a clip is 24 fps by default in this pack, and a line of dialogue never crosses a cut, so the frame range is the clip length, not an afterthought.

```python
import bpy
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.length_unit = 'METERS'
scene.render.fps = 24
scene.frame_start = 1
scene.frame_end = 240
for obj in bpy.context.selected_objects:
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
```

## 3. Render setup (Eevee defaults)

Eevee is the default engine because it renders fast on a CPU with no GPU. Cycles is opt-in only: use it only when the person explicitly asks, and warn them it will be slow on this machine. Blender 4.2 and later call the engine `BLENDER_EEVEE_NEXT`; older versions call it `BLENDER_EEVEE`. The snippet tries the new name first and falls back. `//renders/frame_` is relative to the .blend file, so frames land in a `renders` folder next to it as `frame_0001.png`, `frame_0002.png`, and so on. Keep samples at 64 or below; higher values cost render time the CPU cannot spare. Transparent background (needed when frames will be encoded with an alpha channel) is the last line; leave it off for ordinary renders.

```python
import bpy
scene = bpy.context.scene
try:
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
except Exception:
    scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
scene.render.fps = 24
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = "//renders/frame_"
scene.eevee.taa_render_samples = 64
scene.render.film_transparent = False
```

Camera moves live in the `blender-turntable`, `blender-dolly-rotate`, `blender-crane-shot`, and `blender-perfect-loop` skills, not here.

## 4. Geometry helpers

Rule: fix the script, never the mesh by hand. Hand edits do not survive a re-run and cannot be repeated on the next asset. Keep modifiers live until a later step needs real geometry (export, or a boolean that depends on it). For a boolean cut, the cutter object stays in the scene; hide it from the render rather than deleting it, so the cut can be adjusted. When an export needs modifiers baked in, the export step applies them; see `game-model-pipeline` for the asset budgets and export presets that decide when.

```python
import bpy
obj = bpy.context.active_object
bevel = obj.modifiers.new(name="Bevel", type='BEVEL')
bevel.width = 0.02
bevel.segments = 2
subsurf = obj.modifiers.new(name="Subdivision", type='SUBSURF')
subsurf.levels = 2
subsurf.render_levels = 2
mirror = obj.modifiers.new(name="Mirror", type='MIRROR')
mirror.use_axis[0] = True
array = obj.modifiers.new(name="Array", type='ARRAY')
array.count = 6
array.relative_offset_displace[0] = 1.0
cutter = bpy.data.objects["Cutter"]
cut = obj.modifiers.new(name="Cut", type='BOOLEAN')
cut.operation = 'DIFFERENCE'
cut.object = cutter
cutter.hide_render = True
```

## 5. Material helpers

Create a Principled BSDF material and assign it. One material per surface type, named for what it is, so the material list stays readable. Change an existing material instead of making a duplicate: find it in `bpy.data.materials` by name and change the same three inputs. Metallic stays 0.0 for wood, cloth, plastic, and skin; raise it only for real metal. Roughness 0.0 is a mirror and 1.0 is chalk; most everyday surfaces sit between 0.4 and 0.8.

```python
import bpy
mat = bpy.data.materials.new(name="Wood_Dark")
mat.use_nodes = True
bsdf = mat.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.12, 0.08, 0.04, 1.0)
bsdf.inputs["Roughness"].default_value = 0.7
bsdf.inputs["Metallic"].default_value = 0.0
bpy.context.active_object.data.materials.append(mat)
```

## 6. Mixamo retargeting (honest workflow)

There is no one-click retarget button in vanilla Blender, and this skill does not claim otherwise. Mixamo animation reaches a Mixamo character through matching bone names, and when the names differ the fix is manual bone mapping. Budget time for that; do not promise a finished animated character in one step.

1. Download the character from Mixamo as FBX (T-pose) and the animation as a separate FBX, the animation "without skin" so it brings only the rig and the motion.
2. Import the character FBX first, then the animation FBX, with `execute_code` calling `bpy.ops.import_scene.fbx`.
3. The animation import creates a second armature. Select the character armature, open the Action Editor, and pick the imported action from the action dropdown. The action name usually matches the animation file name; if the list is empty, the import brought no action and the FBX needs re-downloading.
4. Place the clip on the timeline with the NLA editor so it survives switching actions. Replace `"Armature"` and `"Walk"` with the real names from the scene; check them with `list_scene_items` and the Action Editor first.

```python
import bpy
arm = bpy.data.objects["Armature"]
action = bpy.data.actions["Walk"]
arm.animation_data_create()
track = arm.animation_data.nla_tracks.new()
track.strips.new(name="Walk", start=1, action=action)
```

Common failures, and the real fix for each: character imports 100 times too big, because Mixamo exports in centimetres, so scale the imported armature to 0.01 on all axes, apply the scale (section 2), then check the height against a 1.7 m reference. First frame is a T-pose, then the body snaps, because the animation starts from its own first pose, not the T-pose, so trim the first few frames or set the strip start a few frames in so the T-pose never renders. Feet slide or the character drifts, because Mixamo root motion lives in the hips, not a root bone: either keep it and let the character move through the scene, or zero the hips location keys and accept sliding feet instead, and say which one you chose. Bones do not move at all, because the bone names do not match between the character rig and the animation rig: there is no automatic fix, so open both armatures side by side, rename the character bones to match the animation (or the other way round), and re-assign the action.

## 7. Encode helpers

Frames come out as a PNG sequence; ffmpeg turns them into video. The repo's `ffmpeg` skill has the full encoding details. The three commands used in this pack, all at 24 fps from `frame_%04d.png`: ProRes 4444 keeps alpha for editing or compositing later; VP9 keeps alpha for the web; MP4 is the plain shareable file for everything else. Alpha output needs Film Transparent enabled (section 3) before rendering; turning it on after the frames exist changes nothing.

```sh
ffmpeg -framerate 24 -i frame_%04d.png -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le out.mov
ffmpeg -framerate 24 -i frame_%04d.png -c:v libvpx-vp9 -pix_fmt yuva420p -auto-alt-ref 0 out.webm
ffmpeg -framerate 24 -i frame_%04d.png -c:v libx264 -pix_fmt yuv420p out.mp4
```

## Check it worked

- `ping` returns `{"pong": true}` and `get_scene_info` names the scene the person meant.
- Units read metres, fps reads 24, and the frame range matches the clip.
- Selected objects show scale 1, 1, 1 after applying transforms.
- A viewport screenshot shows the expected objects, materials, and camera framing.
- Rendered frames land in the named folder as a numbered PNG sequence, and the chosen ffmpeg command produces a video that plays.
- A Mixamo clip plays on the character armature without snapping, and the character is the right height against a 1.7 m reference.

## Limits

- The MCP link needs Blender open with the addon server running; it cannot start Blender, open a file, or recover an unsaved scene.
- `execute_code` cannot undo a bad script on its own: save before every script, and keep scripts small so a failure costs one step, not the scene.
- Eevee on this CPU is fast but not a path tracer: glass, soft shadows, and bounce light look simpler than Cycles. That is the trade for render speed, not a bug.
- Mixamo retargeting is manual bone-name work in vanilla Blender. Any claim of automatic retargeting needs an addon the person installs first, and this skill does not assume one exists.
- Poly Haven assets are a separate step: see the `blender-polyhaven-*` skills, and check `get_polyhaven_status` before using any Poly Haven command.
