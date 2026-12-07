---
name: blender-product-polish
description: "Light a product with a three-point studio setup, clean up its materials and edges, and set a plain studio backdrop and contact shadow so the shot looks like an advert before any camera move is added."
---

# Product Polish

Make a product shot look like an advert before any camera move is added. Three-point studio lighting, a clean backdrop, bevelled edges, tidy Principled BSDF materials, and a soft contact shadow under the product. The camera skills in this pack do the moving; this skill makes the thing being filmed worth looking at. Do the polish first, then hand off to `blender-turntable`, `blender-slow-zoom`, `blender-dolly-rotate`, or `blender-crane-shot` for the move.

## When to use this skill

- The person wants a product shot, an advert look, a studio render, or a product that looks clean and premium rather than flat and grey.
- The model exists but looks dull, harsh, plasticky, or lost against a messy background.
- Before any camera move is set up. Lighting and materials decide the look; a good move cannot rescue a bad one.

## Prerequisites

- Blender is open on the person's Windows laptop, with the MCP for
  Blender addon server running. The MCP server is started with
  `uvx mcp-for-blender` and talks over a TCP socket on localhost, port
  9876 by default.
- The scene is saved. Save the .blend file before running any code
  through the MCP server, because `execute_code` runs arbitrary Python
  inside Blender.
- The product object and its size are known. Lighting distances and
  the backdrop size both come from the product's dimensions.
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
2. **Pick the product and measure it.** List the scene contents and
   confirm the exact object name. Do not guess a name:
   ```json
   {"type": "list_scene_items", "params": {"query": "", "limit": 50}}
   ```
   Note the product's dimensions and where its base sits. The lights,
   the backdrop, and the shadow all scale from those numbers.
3. **Set up three-point studio lighting.** Key, fill, and rim, all area lights, all aimed at the product. The key is the main light, large and soft, at 45 degrees to one side and above. The fill is weaker, on the opposite side, to lift the shadows the key leaves. The rim sits behind the product and separates it from the backdrop:
   ```python
   import bpy
   import math
   from mathutils import Vector
   target = bpy.data.objects["Product"]
   corners = [target.matrix_world @ Vector(c) for c in target.bound_box]
   centre = sum(corners, Vector()) / 8
   size = max(target.dimensions.x, target.dimensions.y, target.dimensions.z)
   lights = [
       ("Key_Light", "AREA", (centre.x + size * 1.5, centre.y - size * 1.5, centre.z + size * 1.5), 1000, size * 1.2),
       ("Fill_Light", "AREA", (centre.x - size * 1.5, centre.y - size * 1.0, centre.z + size * 0.5), 400, size * 1.0),
       ("Rim_Light", "AREA", (centre.x, centre.y + size * 1.8, centre.z + size * 1.0), 800, size * 0.8),
   ]
   for name, light_type, location, energy, light_size in lights:
       bpy.ops.object.light_add(type=light_type, location=location)
       light = bpy.context.active_object
       light.name = name
       light.data.energy = energy
       light.data.shape = "DISK"
       light.data.size = light_size
       direction = centre - light.location
       light.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
   ```
   Replace `"Product"` with the real object name from step 2. The energy values suit a product around a metre across; scale them with the product and keep the ratio roughly key 1000, fill 400, rim 800. A large area light gives soft shadows; if the shadows look harsh, increase the light size before touching anything else.
4. **Set a clean backdrop.** The backdrop must be plain and free of distractions. For a light studio, a large plane under the product with a white world background; for a dark studio, the same plane with a near-black world background. An infinite white look comes from the plane and the background being the same brightness so the horizon disappears:
   ```python
   import bpy
   world = bpy.data.worlds["World"]
   world.use_nodes = True
   background = world.node_tree.nodes["Background"]
   background.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
   background.inputs["Strength"].default_value = 1.0
   ```
   For a dark studio, use a colour near (0.02, 0.02, 0.02, 1.0) instead. Put a ground plane under the product at the height of its base, large enough to fill the frame from every camera angle the shot will use. If the shot is a turntable, the plane must be large in every direction, because the camera sees the ground from all sides.
5. **Bevel the edges.** Real products never have perfectly sharp
   edges, and sharp edges catch light in a way that looks fake. Add a
   small bevel modifier to the product so highlights run along the
   edges the way they do on a real object:
   ```python
   import bpy
   target = bpy.data.objects["Product"]
   bpy.context.view_layer.objects.active = target
   bevel = target.modifiers.new(name="Edge_Bevel", type="BEVEL")
   bevel.width = 0.005
   bevel.segments = 3
   bevel.limit_method = "ANGLE"
   ```
   The width suits a product around a metre across; scale it to the product, and keep it small enough that it never changes the silhouette. If the product has flat faces that must stay crisp, the angle limit keeps the bevel to the sharp edges only.
6. **Clean up the materials.** Open each material on the product and make sure it uses a Principled BSDF node with sensible values. The usual problems are a roughness of 0, which looks like chrome, a roughness of 1, which looks like chalk, and a base colour that was left at the default grey. Set them deliberately:
   ```python
   import bpy
   target = bpy.data.objects["Product"]
   for slot in target.material_slots:
       mat = slot.material
       if mat is None or not mat.use_nodes:
           continue
       bsdf = mat.node_tree.nodes.get("Principled BSDF")
       if bsdf is None:
           continue
       bsdf.inputs["Roughness"].default_value = 0.35
       bsdf.inputs["Metallic"].default_value = 0.0
       bsdf.inputs["Specular IOR Level"].default_value = 0.5
   ```
   Roughness 0.35 and metallic 0 suit painted plastic, packaging, and most consumer products. Metal products need metallic near 1.0 and a lower roughness; glass needs transmission rather than a tweak to these values. Set the base colour from the real product, not from a guess, and ask the person if it is not obvious. Do not invent a brand colour.
7. **Add a soft contact shadow.** The product must look like it sits
   on the ground, not like it floats above it. The ground plane
   catches the shadow from the key light; making the plane a shadow
   catcher keeps the backdrop clean while grounding the product:
   ```python
   import bpy
   ground = bpy.data.objects["Ground"]
   ground.is_shadow_catcher = True
   ```
   The plane must be named `Ground`, or the name in the snippet must be changed to match. If the shadow is too dark, raise the fill light or the world strength a little. If there is no shadow at all, check that the key light is above the product and that the ground plane is below the product's base rather than intersecting it.
8. **Frame the shot with safe margins.** Put the camera on a 50 mm
   lens, centre the product, and leave clear space around it on all
   sides: at least a tenth of the frame width on each side for a
   product that fills the frame, more if text or a logo will be added
   later. Take a viewport screenshot and check the framing:
   ```json
   {"type": "get_viewport_screenshot", "params": {}}
   ```
   The product should sit slightly below the centre of the frame, not dead centre, so the shot has room to breathe at the top. If the product touches any edge of the frame, move the camera back; do not scale the product down to fit.
9. **Set the render settings.** Eevee, 1920x1080, 24 fps, PNG frames
   into a folder of their own:
   ```python
   import bpy
   scene = bpy.context.scene
   scene.render.engine = "BLENDER_EEVEE_NEXT"
   scene.render.resolution_x = 1920
   scene.render.resolution_y = 1080
   scene.render.fps = 24
   scene.render.image_settings.file_format = "PNG"
   scene.render.filepath = "C:/renders/product/frame_"
   ```
   Use `BLENDER_EEVEE` instead of `BLENDER_EEVEE_NEXT` on Blender versions before 4.2. The output folder must exist before rendering. For a still image rather than a clip, render a single frame with `bpy.ops.render.render(write_still=True)` and skip the encoding step.
10. **Render and encode.** Render the sequence, then encode a
    shareable clip:
    ```python
    import bpy
    bpy.ops.render.render(animation=True)
    ```
    ```bash
    ffmpeg -framerate 24 -i frame_%04d.png -c:v libx264 -pix_fmt yuv420p out.mp4
    ```
    For a cut-out version with transparency, enable Film then Transparent in the render settings before rendering and encode with ProRes 4444:
    ```bash
    ffmpeg -framerate 24 -i frame_%04d.png -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le out.mov
    ```
    Full encoding options live in the `ffmpeg` skill. Hand the
    polished scene to one of the camera skills for the move.

## Check it worked

- Take a viewport screenshot and a test render of one frame. The product must be evenly lit with no blown-out highlights and no pitch-black side; the backdrop must be plain; the product must sit on the ground with a visible soft shadow under it.
- Zoom into the test frame. The edges must show a soft highlight from the bevel, not a hard black line. If an edge looks razor sharp, the bevel is too small or missing on that part.
- Confirm the product fills the frame with safe margins on all sides and nothing is cropped. If the framing is wrong, fix the camera, not the product.

## Honest limits

- Three-point lighting makes a good product look great; it does not make a bad model look good. Rough topology, stretched UVs, and missing textures still show, and they need modelling or texturing work, not more light.
- Eevee is fast on a CPU-only laptop, which is why this pack defaults to it, but its reflections and refractions are approximations. Glass, chrome, and mirrors will look plausible rather than exact; Cycles renders them properly but is slow without a GPU, so only switch if the person explicitly asks for it.
- The energy values in step 3 are starting points, not a prescription. Light falls off with distance, so a product ten times larger needs far more than ten times the energy. Judge by the test render, not by the numbers.
- Asset budgets and export presets for taking a polished product into a game engine live in `game-model-pipeline`, not here. This skill is about the look of the shot.
