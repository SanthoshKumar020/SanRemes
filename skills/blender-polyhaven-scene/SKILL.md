---
name: blender-polyhaven-scene
description: "Build a whole Blender scene from free Poly Haven models: pick a setting, search by category, download and place models at real-world scale on a ground plane with HDRI light, and hand the shot to a camera skill."
---

# Poly Haven Scene Builder

Build a complete scene by kitbashing free Poly Haven models: a street, an
interior, a patch of nature. All Poly Haven assets are free, need no API
key, and are licensed CC0, so the finished scene can be rendered and
shared freely. This skill builds the set; a camera skill shoots it.

Credit Poly Haven by name wherever the models are used, for example in
the project notes: "Models: Poly Haven".

## When to use this skill

- The person wants a whole scene built from ready-made models rather
  than modelled from scratch: a room, a street corner, a forest clearing.
- The person asks for a setting, a mood, or a list of props to appear in
  a shot.
- A camera skill needs a set to shoot, or a render needs more than one
  object in frame.

## Prerequisites

- Blender is open on the person's Windows laptop with the "MCP for
  Blender" addon server running. The addon server starts when Blender
  opens.
- SanRemes is connected to Blender through the MCP server: stdio server,
  command `uvx`, args `["mcp-for-blender"]`.
- Poly Haven is enabled in the addon preferences. Check first:
  `{"type": "get_polyhaven_status"}`. If it answers disabled, tell the
  person to enable Poly Haven in the addon preferences before continuing.
- The .blend file is saved. Save it again before any `execute_code` run.
  `execute_code` runs arbitrary Python inside Blender, so never run code
  that deletes files or touches anything outside the scene.
- This laptop is CPU-only with 7.2 GB of RAM. Default to the Eevee render
  engine, 1920x1080, 24 fps, PNG sequence output. Cycles is opt-in only.
  Keep the model count modest: a dozen mid-size models is plenty, and
  each one costs RAM.

## Workflow

1. **Check the connection and the empty stage.** Send
   `{"type": "ping"}` and expect
   `{"status": "success", "result": {"pong": true}}`. Then send
   `{"type": "get_scene_info"}` to see what is already in the scene.
2. **Pick the setting with the person.** One setting, one mood, one hero
   object. For example: a quiet interior with a wooden table as the hero;
   a street corner with a bench as the hero; a forest clearing with a
   large rock as the hero. Write the list down before downloading
   anything: hero object, two or three supporting props, one background
   element. A short list beats a crowded scene.
3. **Browse model categories.** Send:
   `{"type": "get_polyhaven_categories", "params": {"asset_type": "models"}}`
   Match each item on the list to a category: furniture, architecture,
   nature, props.
4. **Search and preview each model.** For each item send:
   `{"type": "search_polyhaven_assets", "params": {"asset_type": "models", "category": "<category>", "query": "<item such as wooden table>", "limit": 8}}`
   Then preview the candidates:
   `{"type": "get_polyhaven_asset_preview", "params": {"asset_id": "<id from the search results>"}}`
   Choose by silhouette and style, not by thumbnail polish: a model that
   fits the setting matters more than a pretty render of it. Use the
   `min_size_m` param when the setting needs a size range, for example
   to keep a tree above two metres.
5. **Download one model at a time.** Send:
   `{"type": "download_polyhaven_asset", "params": {"asset_id": "<chosen id>", "asset_type": "models", "resolution": "1k"}}`
   For models the resolution controls the texture size. Use 1k for
   background props and 2k for the hero object. After each download, send
   `{"type": "list_scene_items", "params": {"query": "", "limit": 20}}`
   and note the exact name of the new object, so the next steps target
   the right one.
6. **Add a ground plane.** Everything in the scene needs something to
   stand on. Run this through `execute_code`:
   ```python
   import bpy
   bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
   ground = bpy.context.active_object
   ground.name = "Ground"
   ```
   A 20-metre plane suits an interior or street corner. For a nature
   scene, use 40 metres so the horizon does not show the plane's edge.
7. **Place each model at real-world scale.** Poly Haven models arrive at
   real-world size: 1 unit is 1 metre. Do not rescale them unless the
   search result says the model is the wrong size for the setting. Set
   each object's location through `execute_code`, giving it a different
   rotation around Z so repeated props do not look cloned:
   ```python
   import bpy
   obj = bpy.data.objects.get("Table")
   obj.location = (0, 0, 0)
   obj.rotation_euler[2] = 0.5
   ```
   Replace the object name, location, and rotation with the real ones.
   Rough layout first, exact placement after the camera is set.
8. **Drop every object onto the ground.** A downloaded model can arrive
   floating above the plane or sunk into it. Run this through
   `execute_code` for each placed object:
   ```python
   import bpy
   from mathutils import Vector
   obj = bpy.context.active_object
   corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
   min_z = min(c.z for c in corners)
   obj.location.z -= min_z
   ```
   This reads the object's lowest point in world space and lowers it
   until that point touches z = 0. An object whose origin is already at
   its base does not move, which is the correct result.
9. **Light the scene with an HDRI.** Follow `blender-polyhaven-hdri`:
   pick an HDRI that fits the setting, download it at 1k for the
   blocking pass and 4k for the final, set it as the world environment,
   and rotate it so the brightest area sits behind the hero object. An
   interior wants a soft indoor HDRI; a street wants a sky with a clear
   sun direction.
10. **Run the placement checklist.** Send
    `{"type": "get_viewport_screenshot"}` from the camera view and from
    a top view, and check all three:
    - No two objects overlap or intersect. A chair leg inside a table
      leg is the usual miss.
    - Every object sits on the ground. Nothing floats, nothing is sunk.
    - The camera can see the hero object with nothing blocking it.
    Fix what fails, then screenshot again. Do not render until the
    checklist passes.
11. **Hand off to a camera skill.** This skill builds the set; it does
    not shoot it. Hand the finished scene to `blender-turntable` for an
    orbit, `blender-dolly-rotate` for a push-in, or
    `blender-crane-shot` for a rise. Those skills set the camera, the
    render defaults (Eevee, 1920x1080, 24 fps, PNG sequence), and the
    `ffmpeg` encode.
12. **Save the scene.** Save the .blend with a name that says what it is,
    such as `street_corner.blend`, and write the Poly Haven credit into
    the project notes: "Models and HDRI: Poly Haven".

## Check it worked

- `list_scene_items` shows the ground plane, the hero object, the
  supporting props, and the background element, each with a sensible
  name.
- The camera-view screenshot shows the hero object clearly, nothing
  floating, nothing overlapping, and the HDRI lighting the set.
- The top-view screenshot shows a layout with breathing room: objects
  spaced apart, not piled in the centre.
- The project notes name Poly Haven as the model source.

## Limits

- Poly Haven models are what they are: a downloaded model cannot be
  reshaped by this skill. If the perfect prop does not exist in the
  library, say so and offer the closest match rather than forcing a bad
  fit. For export budgets and engine-ready checks see
  `game-model-pipeline`.
- A scene of many 2k-textured models can use up the laptop's 7.2 GB of
  RAM. If the viewport gets slow, drop background props to 1k textures
  or remove the ones the camera never sees.
- Models arrive with their own materials. To change one, use
  `blender-polyhaven-material` or `blender-polyhaven-texture`; do not
  edit the downloaded material in place, or the change is lost the next
  time the model is re-downloaded.
- This skill does not animate anything. For a moving camera, use the
  camera skills; for an animated object, use `game-model-pipeline`.
