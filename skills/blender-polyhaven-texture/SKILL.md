---
name: blender-polyhaven-texture
description: "Apply a free Poly Haven texture to a Blender surface properly: pick the right resolution for the object's real-world size, apply it with correct UV mapping and scale, and verify in the viewport before rendering."
---

# Poly Haven Texture Apply

Apply a real scanned texture from Poly Haven to a surface the right way:
the right resolution for the object's real-world size, the right UV
mapping, and the scale set from the texture's real-world dimensions. All
Poly Haven assets are free, need no API key, and are licensed CC0.

Credit Poly Haven by name wherever the texture is used, for example in
the project notes: "Textures: Poly Haven".

## When to use this skill

- The person wants a texture on a surface: wood on a table, brick on a
  wall, concrete on a floor, fabric on a seat.
- A texture is already applied but looks wrong: stretched, smeared,
  tiled too small, or blurry.
- A material swap from `blender-polyhaven-material` needs its scale or
  mapping fixed.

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
   and identify the object. Select it in Blender, or note its exact name.
2. **Measure the object.** A texture choice starts from real-world size.
   Run this through `execute_code` and read the printed dimensions:
   ```python
   import bpy
   obj = bpy.context.active_object
   print(obj.name, "dimensions in metres:", tuple(round(d, 2) for d in obj.dimensions))
   ```
   A 0.5-metre prop and a 10-metre wall need very different resolutions.
3. **Pick the resolution from the size.** Use 1k for objects under about
   a metre, 2k for objects up to a few metres, 4k only for large surfaces
   the camera gets close to, such as a floor or a hero wall. A 1k texture
   stretched over a 10-metre wall looks soft and blurry; a 4k texture on
   a 0.5-metre prop wastes RAM on this 7.2 GB laptop for no visible gain.
4. **Browse texture categories.** Send:
   `{"type": "get_polyhaven_categories", "params": {"asset_type": "textures"}}`
   Pick the category that fits: wood, brick, concrete, fabric, metal.
5. **Search for the texture.** Send:
   `{"type": "search_polyhaven_assets", "params": {"asset_type": "textures", "category": "<category>", "query": "<surface such as oak planks or red brick>", "limit": 10}}`
   Use the `attributes` param when the search supports it, for example
   to ask for a rough or smooth variant. Unfiltered lists are ranked by
   download count.
6. **Preview before downloading.** For each candidate send:
   `{"type": "get_polyhaven_asset_preview", "params": {"asset_id": "<id from the search results>"}}`
   Look at the thumbnail: grain size, colour, how regular the pattern
   is. A very regular pattern shows its tiling repeat clearly on a large
   surface; a more irregular one hides it.
7. **Note the texture's real-world size.** The search result or the asset
   page lists the physical size the texture covers, often 1 or 2 metres
   across. Write it down. The mapping scale in step 10 comes from this
   number, so do not skip it.
8. **Download.** Send:
   `{"type": "download_polyhaven_asset", "params": {"asset_id": "<chosen id>", "asset_type": "textures", "resolution": "2k"}}`
   Replace 2k with the resolution chosen in step 3.
9. **Apply the texture.** Send:
   `{"type": "set_texture", "params": {"asset_id": "<downloaded asset id>", "object_name": "<object name>"}}`
   Then send `{"type": "get_viewport_screenshot"}` and look. If
   `set_texture` errors, or the surface looks unchanged, use the manual
   wiring in step 11 instead.
10. **Set the scale from the real-world size.** A texture that covers 2
    metres should repeat once every 2 metres on the object. Add a Mapping
    node between the texture coordinate and the image texture, and set
    its scale to 1 divided by the texture's real-world size in metres.
    For a 2-metre texture, the scale is 0.5 on X and Y. Run this through
    `execute_code`, replacing the material and image names with the real
    ones:
    ```python
    import bpy
    mat = bpy.context.active_object.active_material
    nt = mat.node_tree
    tex = nt.nodes.get("Image Texture")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (0.5, 0.5, 0.5)
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    ```
    If the pattern still looks too big or too small, change the scale in
    small steps and screenshot after each change. Do not eyeball it once
    and move on: scale is the difference between a believable surface
    and an obvious texture.
11. **Manual fallback: wire the maps yourself.** First list what the
    download brought in, through `execute_code`:
    ```python
    import bpy
    for img in bpy.data.images:
        print(img.name)
    ```
    Then build the material, replacing the image names with the real ones
    from the listing:
    ```python
    import bpy
    obj = bpy.context.active_object
    mat = bpy.data.materials.new(name="PolyHaven_Texture")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    color_tex = nt.nodes.new("ShaderNodeTexImage")
    color_tex.image = bpy.data.images.get("concrete_2k_color.png")
    nt.links.new(color_tex.outputs["Color"], bsdf.inputs["Base Color"])
    rough_tex = nt.nodes.new("ShaderNodeTexImage")
    rough_tex.image = bpy.data.images.get("concrete_2k_roughness.png")
    rough_tex.image.colorspace_settings.name = "Non-Color"
    nt.links.new(rough_tex.outputs["Color"], bsdf.inputs["Roughness"])
    obj.data.materials[0] = mat
    ```
    If a normal map came with the set, add a Normal Map node between its
    image texture and the Principled BSDF Normal input, and set that image
    to Non-Color too. Colour maps stay in sRGB; roughness, normal, and
    displacement maps must be Non-Color or the surface renders wrong.
12. **Verify in the viewport before rendering.** Send
    `{"type": "get_viewport_screenshot"}` from the camera view. The
    texture should read clearly at the distance the camera will actually
    use, with no stretching and no obvious tiling repeat. Only then render
    a check still at 1920x1080 in Eevee, as in `blender-polyhaven-material`.

## The common failure: stretched texture, missing UVs

A texture looks stretched into long smears when the mesh has no UV map:
Blender has no coordinates to place the texture with, so it smears one
part of the image across whole faces. Fix it one of two ways, then
screenshot again:

- **Unwrap the mesh.** Select the object and run this through
  `execute_code`:
  ```python
  import bpy
  bpy.ops.object.mode_set(mode="EDIT")
  bpy.ops.uv.smart_project(angle_limit=66, island_margin=0.02)
  bpy.ops.object.mode_set(mode="OBJECT")
  ```
  Smart project cuts the mesh into islands and lays them flat. It suits
  props and hard-surface objects. Organic shapes and hero meshes deserve
  a careful manual unwrap by the person instead.
- **Use box projection.** If unwrapping is awkward, set the image texture
  node's projection to Box and its blend to 0.1. Box projection maps the
  texture from six sides, so it works on meshes with no UVs at all. It
  suits rocks, walls, and rough shapes, and it looks wrong on anything
  with a clear grain direction, such as wood planks.

## Check it worked

- `get_viewport_screenshot` shows the texture at a believable scale,
  with no stretching, smearing, or obvious tiling repeat.
- The object has a UV map, or the texture node uses box projection.
  One of the two must be true.
- The roughness and normal maps are wired when the set includes them,
  and every non-colour map is set to Non-Color.
- The rendered check still shows the texture clearly at the camera
  distance the person will use.
- The project notes name Poly Haven as the texture source.

## Limits

- A texture cannot fix bad geometry. On a very low-poly mesh the texture
  follows the flat faces, and no mapping choice hides that. For mesh and
  export budgets see `game-model-pipeline`.
- Tiling repeat is visible on large flat surfaces when the pattern is
  regular. Rotating the mapping slightly, or mixing two scales of the
  same texture, hides it; this skill keeps to the single-scale setup,
  and a visible repeat on a hero surface is a job for the person.
- Poly Haven texture sets vary: some include roughness and normal maps,
  some do not. If a set has only a colour map, say so plainly instead of
  pretending the surface is fully shaded.
- Texture resolution is capped by the laptop: 4k texture sets on several
  large surfaces can use up the 7.2 GB of RAM. Drop background surfaces
  to 2k or 1k before blaming the render for being slow.
