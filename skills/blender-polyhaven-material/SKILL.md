---
name: blender-polyhaven-material
description: "Swap the material on a Blender object for a free Poly Haven material: find it by category, preview it, download it, apply it without destroying the original, and tune scale and roughness."
---

# Poly Haven Material Swap

Replace the material on an object with a real scanned material from Poly
Haven: wood, metal, fabric, stone, concrete. All Poly Haven assets are
free, need no API key, and are licensed CC0. The swap is reversible: the
original material is kept safe in the file, so the person can always go
back.

Credit Poly Haven by name wherever the material is used, for example in
the project notes: "Material: Poly Haven".

## When to use this skill

- The person wants a different material on an object: a wooden table,
  a metal casing, a fabric seat, a stone wall.
- A placeholder grey material needs to become a real surface.
- The person asks for a Poly Haven material by name, category, or look.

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

1. **Check the connection and the target.** Send `{"type": "ping"}` and
   expect `{"status": "success", "result": {"pong": true}}`. Then send
   `{"type": "list_scene_items", "params": {"query": "", "limit": 20}}`
   and identify the object that needs the new material. Select it in
   Blender, or note its exact name for the commands below.
2. **Look at the current material.** Run this through `execute_code` and
   read the output:
   ```python
   import bpy
   obj = bpy.context.active_object
   print(obj.name)
   for slot in obj.data.materials:
       print(slot.name if slot else "empty slot")
   ```
3. **Never overwrite the original material.** Duplicate it first and keep
   the duplicate in the file with a fake user, so it survives even with
   nothing assigned to it. Run this through `execute_code`:
   ```python
   import bpy
   obj = bpy.context.active_object
   orig = obj.active_material
   backup = orig.copy()
   backup.name = orig.name + "_backup"
   backup.use_fake_user = True
   print("kept original as", backup.name)
   ```
   The original material datablock is now safe. The swap can always be
   undone by assigning the backup back to the object.
4. **Browse material categories.** Send:
   `{"type": "get_polyhaven_categories", "params": {"asset_type": "textures"}}`
   Poly Haven materials are texture sets, so they live under textures.
   Pick the category that fits: wood, metal, fabric, stone, concrete.
5. **Search for the material.** Send:
   `{"type": "search_polyhaven_assets", "params": {"asset_type": "textures", "category": "<category>", "query": "<look such as oak, brushed steel, linen>", "limit": 10}}`
   Use the `attributes` param when the search supports it, for example
   to ask for a rough or smooth variant. Unfiltered lists are ranked by
   download count.
6. **Preview before downloading.** For each candidate send:
   `{"type": "get_polyhaven_asset_preview", "params": {"asset_id": "<id from the search results>"}}`
   Look at the thumbnail: grain direction, colour, how busy the pattern
   is. A very busy pattern at a small scale turns to noise on the object.
7. **Download at a sensible resolution.** Send:
   `{"type": "download_polyhaven_asset", "params": {"asset_id": "<chosen id>", "asset_type": "textures", "resolution": "2k"}}`
   Use 1k for small props, 2k for a normal object, 4k only for a large
   hero surface close to the camera. A 4k texture set on a small prop
   wastes RAM on this 7.2 GB laptop for no visible gain.
8. **Apply the material to the object.** Send:
   `{"type": "set_texture", "params": {"asset_id": "<downloaded asset id>", "object_name": "<object name>"}}`
   Then send `{"type": "get_viewport_screenshot"}` and check the result.
   If `set_texture` errors or the object looks unchanged, fall back to
   the manual node wiring in step 9.
9. **Manual fallback: wire the texture nodes yourself.** First list what
   the download brought in, through `execute_code`:
   ```python
   import bpy
   for img in bpy.data.images:
       print(img.name)
   ```
   Then build the material from the maps, replacing the image names with
   the real ones from the listing:
   ```python
   import bpy
   obj = bpy.context.active_object
   mat = bpy.data.materials.new(name="PolyHaven_Material")
   mat.use_nodes = True
   nt = mat.node_tree
   bsdf = nt.nodes.get("Principled BSDF")
   color_tex = nt.nodes.new("ShaderNodeTexImage")
   color_tex.image = bpy.data.images.get("oak_2k_color.png")
   nt.links.new(color_tex.outputs["Color"], bsdf.inputs["Base Color"])
   rough_tex = nt.nodes.new("ShaderNodeTexImage")
   rough_tex.image = bpy.data.images.get("oak_2k_roughness.png")
   rough_tex.image.colorspace_settings.name = "Non-Color"
   nt.links.new(rough_tex.outputs["Color"], bsdf.inputs["Roughness"])
   obj.data.materials[0] = mat
   ```
   If a normal map came with the set, add a Normal Map node between its
   image texture and the Principled BSDF Normal input, and set that image
   to Non-Color too. Colour maps stay in sRGB; roughness, normal, and
   displacement maps must be Non-Color or the surface renders wrong.
10. **Tune the scale.** A Poly Haven texture covers a known real-world
    size, often 1 or 2 metres across. If the grain looks too big or too
    small, add a Mapping node between the texture coordinate and the
    image texture and set its scale to 1 divided by the real-world size
    in metres. For a 2-metre texture on a 1-metre object, a scale of 0.5
    makes the pattern repeat twice across it. Check the result with
    `{"type": "get_viewport_screenshot"}` after every change.
11. **Tune the roughness.** If the surface looks too shiny or too dull,
    adjust the Principled BSDF Roughness value directly through
    `execute_code`:
    ```python
    import bpy
    mat = bpy.context.active_object.active_material
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 0.6
    ```
    Roughness 0 is a mirror, 1 is fully matte. Most real surfaces sit
    between 0.4 and 0.8.
12. **Render a check still.** Set Eevee, 1920x1080, PNG, and render one
    frame through `execute_code`:
    ```python
    import bpy
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE_NEXT" if bpy.app.version >= (4, 2) else "BLENDER_EEVEE"
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = "C:/renders/material_check/check.png"
    scene.render.film_transparent = False
    bpy.ops.render.render(write_still=True)
    ```
    Look at the still: the material should read clearly at the camera
    distance the person will actually use.

## Check it worked

- `get_viewport_screenshot` shows the new material on the right object,
  with the pattern at a believable scale.
- The original material still exists in the file as a backup with
  `_backup` in its name and a fake user, so the swap is reversible.
- The rendered check still shows the material clearly, with no stretched
  or smeared pattern. If the pattern is stretched, the object needs UVs:
  see `blender-polyhaven-texture`.
- The project notes name Poly Haven as the material source.

## Limits

- `set_texture` applies the downloaded texture to the object, but the
  exact result depends on the object's existing UVs. A stretched result
  is a UV problem, not a material problem; see
  `blender-polyhaven-texture` for the fix.
- A material swap changes the look, not the shape. It cannot fix a bad
  model, and a very glossy material on a low-poly mesh still shows the
  flat faces. For mesh and export budgets see `game-model-pipeline`.
- Texture sets from Poly Haven include several maps. Using only the
  colour map and skipping roughness and normal loses most of the realism;
  wire at least the roughness map whenever one exists.
- If the person wants the whole scene lit to show the material off, use
  `blender-polyhaven-hdri` for the lighting and a camera skill such as
  `blender-turntable` for the shot.
