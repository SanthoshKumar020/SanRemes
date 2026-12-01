---
name: blender-polyhaven-hdri
description: "Light a Blender scene with a free Poly Haven HDRI: browse categories, preview thumbnails, download at a sensible resolution, set it as the world environment, and render a still or turntable that shows the lighting off."
---

# Poly Haven HDRI Showcase

Light a scene with a real photographed environment from Poly Haven. All
Poly Haven assets are free, need no API key, and are licensed CC0, so an
HDRI from here can be used in any render. The HDRI does two jobs at once:
it lights the scene and it gives reflective surfaces something to reflect.

Credit Poly Haven by name wherever the HDRI is used, for example in the
project notes or the render credits: "HDRI lighting: Poly Haven".

## When to use this skill

- The person wants a scene lit by an HDRI, a realistic environment light,
  or a lighting showcase of a model or product.
- The scene looks flat under plain lamps and needs believable light and
  reflections.
- The person asks for a Poly Haven HDRI by name or mood, such as studio,
  sunset, forest, or city night.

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

## Workflow

1. **Check the connection.** Send `{"type": "ping"}` and expect
   `{"status": "success", "result": {"pong": true}}`. Then send
   `{"type": "get_scene_info"}` to see what is already in the scene and
   which object is the hero of the shot.
2. **Browse HDRI categories.** Send:
   `{"type": "get_polyhaven_categories", "params": {"asset_type": "hdris"}}`
   Pick a category that fits the mood, such as studio, outdoor, or night.
3. **Search for a look.** Send:
   `{"type": "search_polyhaven_assets", "params": {"asset_type": "hdris", "category": "<category>", "query": "<mood word such as studio or sunset>", "limit": 10}}`
   Unfiltered lists are ranked by download count, so the most-used HDRIs
   come first. Pick two or three candidates, not one.
4. **Preview before downloading.** For each candidate send:
   `{"type": "get_polyhaven_asset_preview", "params": {"asset_id": "<id from the search results>"}}`
   Look at the thumbnail: where is the brightest area, is the horizon
   level, does the mood fit the subject. Choose the one whose brightest
   area can sit behind the subject.
5. **Download at a sensible resolution.** Send:
   `{"type": "download_polyhaven_asset", "params": {"asset_id": "<chosen id>", "asset_type": "hdri", "resolution": "1k"}}`
   Use 1k for a lighting preview. Use 4k for the final render. Do not use
   8k or higher on this laptop: an 8k HDRI is heavy on 7.2 GB of RAM and
   slows every viewport move and render.
6. **Find the downloaded image.** Run this through `execute_code` and
   read the printed names:
   ```python
   import bpy
   for img in bpy.data.images:
       print(img.name, img.filepath)
   ```
7. **Set the HDRI as the world environment.** If the download already
   wired the world, skip this step. Otherwise run this through
   `execute_code`, replacing the image name with the real one from step 6:
   ```python
   import bpy
   world = bpy.data.worlds["World"]
   world.use_nodes = True
   nt = world.node_tree
   env = nt.nodes.get("Environment Texture")
   if env is None:
       env = nt.nodes.new("ShaderNodeTexEnvironment")
       env.image = bpy.data.images.get("studio_small_09_1k.hdr")
   bg = nt.nodes.get("Background")
   bg.inputs["Strength"].default_value = 1.0
   nt.links.new(env.outputs["Color"], bg.inputs["Color"])
   ```
   If the world has no Background node, add one and link it to the
   Material Output node first, then link the environment texture into it.
8. **Put the brightest area behind the subject.** Add a mapping node
   between the texture coordinate and the environment texture, then rotate
   it around Z. Run this through `execute_code`:
   ```python
   import bpy
   nt = bpy.data.worlds["World"].node_tree
   env = nt.nodes.get("Environment Texture")
   mapping = nt.nodes.new("ShaderNodeMapping")
   mapping.inputs["Rotation"].default_value[2] = 1.2
   tex_coord = nt.nodes.new("ShaderNodeTexCoord")
   nt.links.new(tex_coord.outputs["Generated"], mapping.inputs["Vector"])
   nt.links.new(mapping.outputs["Vector"], env.inputs["Vector"])
   ```
   Then send `{"type": "get_viewport_screenshot"}` and look: the bright
   area should sit behind the subject from the camera's point of view,
   giving a rim of light around its edges. If the bright area is in front,
   the subject looks washed out. Adjust the Z rotation in steps of about
   0.3 radians and screenshot again until the rim sits where it belongs.
9. **Set the strength.** A strength of 1.0 is the honest starting point.
   If the scene is too dark, raise it to 1.5. If the highlights blow out,
   lower it to 0.7. Change it in the Background node through
   `execute_code`:
   ```python
   import bpy
   bg = bpy.data.worlds["World"].node_tree.nodes.get("Background")
   bg.inputs["Strength"].default_value = 1.0
   ```
10. **Render a showcase turntable.** Animate the hero object through one
    full turn over 240 frames (10 seconds at 24 fps), set the render
    defaults, and render the animation:
    ```python
    import bpy
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT" if bpy.app.version >= (4, 2) else "BLENDER_EEVEE"
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100
    scene.render.fps = 24
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = "C:/renders/hdri_showcase/frame_"
    scene.render.film_transparent = False
    scene.frame_start = 1
    scene.frame_end = 240
    obj = bpy.context.active_object
    obj.rotation_euler = (0, 0, 0)
    obj.keyframe_insert(data_path="rotation_euler", frame=1)
    obj.rotation_euler = (0, 0, 6.2832)
    obj.keyframe_insert(data_path="rotation_euler", frame=240)
    bpy.ops.render.render(animation=True)
    ```
    For a single still instead, set `frame_end` to 1 and render one frame.
    Render a 5-second (120-frame) preview first: 240 Eevee frames take a
    while on a CPU-only laptop, and a preview catches a bad rotation
    before the full render.
11. **Encode the turntable.** See the `ffmpeg` skill for details. The
    plain shareable version is:
    `ffmpeg -framerate 24 -i frame_%04d.png -c:v libx264 -pix_fmt yuv420p out.mp4`
    The HDRI is the background here, so there is no alpha channel to
    preserve and no need for ProRes or VP9 with alpha.

## Check it worked

- `get_viewport_screenshot` shows the scene lit by the HDRI, with the
  brightest area behind the subject and a visible rim of light.
- The world node tree contains an Environment Texture node linked to the
  Background node, and the Background strength is between 0.7 and 1.5.
- The rendered frames exist in the output folder and the turntable shows
  the lighting changing across the object's surfaces as it turns.
- The project notes or render credits name Poly Haven as the HDRI source.

## Limits

- An HDRI lights the scene but does not add contact shadows under the
  object the way a real ground bounce would; add a ground plane or a soft
  area light if the object looks like it floats. Shared render helpers
  live in `blender-toolkit`.
- Rotating the HDRI rotates the whole environment, including any visible
  horizon, so a large rotation can put the horizon at a strange angle in
  a wide shot. Keep the rotation small when the HDRI itself is visible.
- 4k is the practical ceiling on this laptop. A 1k preview HDRI is fine
  for blocking out the lighting, but do not judge final reflections from
  it: 1k HDRIs make blurry, smeared reflections on glossy surfaces.
- For a camera move instead of an object turntable, hand the lit scene to
  `blender-turntable`, `blender-dolly-rotate`, or `blender-crane-shot`.
