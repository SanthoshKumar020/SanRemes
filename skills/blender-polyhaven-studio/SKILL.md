---
name: blender-polyhaven-studio
description: "Build a reusable Blender product-studio scene from free Poly Haven assets: backdrop and ground, three-point lighting, an HDRI for reflections, and a neutral ground texture, with the product placed on a mark."
---

# Poly Haven Studio Setup

Build a ready product-studio scene once, save it as a reusable starting
file, and use it for every product shot after that. The set is a backdrop
and ground, three-point lighting, a Poly Haven HDRI for reflections, and
a neutral Poly Haven texture on the ground, with the product placed on a
mark at the centre. All Poly Haven assets are free, need no API key, and
are licensed CC0.

Credit Poly Haven by name wherever the studio assets are used, for
example in the project notes: "Studio HDRI and ground texture: Poly Haven".

## When to use this skill

- The person wants clean product shots: a single object on a plain
  background, well lit, ready to render.
- The person wants a reusable starting .blend for product work, so each
  new product does not need the lights built again.
- A product render looks dull or flat and needs proper studio lighting.

## Prerequisites

- Blender is open on the person's Windows laptop with the "MCP for
  Blender" addon server running. The addon server starts when Blender opens.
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

## Render defaults

Use these exact defaults for every studio render: engine Eevee;
resolution 1920x1080 at 100 percent; frame rate 24 fps; output PNG
sequence, `frame_%04d.png`; Film transparent OFF. The backdrop is the
background, so the render keeps it. Transparency is only for shots that
composite the product over something else later.

## Workflow

1. **Check the connection.** Send `{"type": "ping"}` and expect
   `{"status": "success", "result": {"pong": true}}`. Then send
   `{"type": "get_scene_info"}`. Start from an empty scene: delete the
   default cube, light, and camera if they are in the way, and keep the
   world.
2. **Build the ground.** Run this through `execute_code`:
   ```python
   import bpy
   bpy.ops.mesh.primitive_plane_add(size=10, location=(0, 0, 0))
   ground = bpy.context.active_object
   ground.name = "Ground"
   ```
   A 10-metre plane is big enough that its edges stay out of a normal
   product shot.
3. **Build the backdrop.** Add a tall plane behind the ground, standing
   upright, so the camera sees a seamless wall behind the product:
   ```python
   import bpy
   bpy.ops.mesh.primitive_plane_add(size=10, location=(0, -5, 5))
   backdrop = bpy.context.active_object
   backdrop.name = "Backdrop"
   backdrop.rotation_euler[0] = 1.5708
   ```
   The backdrop stands at the back edge of the ground plane. Keep the
   camera low enough that the seam where the two planes meet stays
   behind the product and out of frame. Give the backdrop a plain light
   grey material: a coloured backdrop fights the product for attention.
4. **Put a neutral Poly Haven texture on the ground.** Follow
   `blender-polyhaven-texture`: search textures for a plain concrete or
   subtle plaster, preview it, download it at 2k, and apply it to the
   ground with its real-world scale. Keep it neutral and low contrast;
   a busy ground texture steals the shot from the product.
5. **Add three-point lighting.** Run this through `execute_code`:
   ```python
   import bpy
   def area_light(name, loc, energy, size):
       bpy.ops.object.light_add(type="AREA", location=loc)
       light = bpy.context.active_object
       light.name = name
       light.data.energy = energy
       light.data.shape = "DISK"
       light.data.size = size
       return light
   key = area_light("Key", (3, -3, 4), 1000, 2)
   fill = area_light("Fill", (-3, -2, 2), 400, 3)
   rim = area_light("Rim", (0, 4, 3), 800, 2)
   ```
   The key is the main light, front-left and above, and it sets the
   exposure. The fill is weaker and opposite, and it softens the shadows
   the key makes. The rim sits behind the product and draws a bright edge
   that separates it from the backdrop. These energies are starting
   values for Eevee: render a test frame and adjust from what it shows,
   rather than trusting the numbers. Point each light at the product
   with a Track To constraint aimed at the product mark from step 7, or
   aim them by hand and confirm with a test render.
6. **Add a Poly Haven HDRI for reflections.** Follow
   `blender-polyhaven-hdri`: pick a studio HDRI, download it at 1k, and
   set it as the world environment. Then turn its strength down low:
   ```python
   import bpy
   bg = bpy.data.worlds["World"].node_tree.nodes.get("Background")
   bg.inputs["Strength"].default_value = 0.4
   ```
   At 0.3 to 0.5 the HDRI gives glossy surfaces something to reflect
   without washing out the three-point lighting. If the product looks
   flat and grey, the HDRI strength is too low; if the key light seems
   to do nothing, it is too high.
7. **Mark the product spot.** Add an empty at the centre of the ground
   and name it `Product_Mark`. The product always goes on the mark:
   ```python
   import bpy
   bpy.ops.object.empty_add(type="PLAIN_AXES", location=(0, 0, 0))
   mark = bpy.context.active_object
   mark.name = "Product_Mark"
   ```
   When a new product arrives, place it at the mark and drop it onto the
   ground, as in `blender-polyhaven-scene`. Never move the lights or the
   backdrop to fit a product; move the product to the mark.
8. **Add the camera.** Place a camera about 3 metres in front of the
   mark, slightly above the product, with a 50 mm lens, and point it at
   the mark:
   ```python
   import bpy
   bpy.ops.object.camera_add(location=(0, -3, 1.2))
   cam = bpy.context.active_object
   cam.name = "Camera"
   cam.data.lens = 50
   mark = bpy.data.objects.get("Product_Mark")
   con = cam.constraints.new("TRACK_TO")
   con.target = mark
   con.track_axis = "TRACK_NEGATIVE_Z"
   con.up_axis = "UP_Y"
   bpy.context.scene.camera = cam
   ```
9. **Set the render defaults.** Run this through `execute_code`:
   ```python
   import bpy
   scene = bpy.context.scene
   scene.render.engine = "BLENDER_EEVEE_NEXT" if bpy.app.version >= (4, 2) else "BLENDER_EEVEE"
   scene.render.resolution_x = 1920
   scene.render.resolution_y = 1080
   scene.render.resolution_percentage = 100
   scene.render.fps = 24
   scene.render.image_settings.file_format = "PNG"
   scene.render.filepath = "C:/renders/studio/frame_"
   scene.render.film_transparent = False
   scene.frame_start = 1
   scene.frame_end = 1
   ```
10. **Render a test still with a stand-in.** Put any simple object on
    the mark, a cube or a downloaded model, and render one frame:
    ```python
    import bpy
    bpy.ops.render.render(write_still=True)
    ```
    Send `{"type": "get_viewport_screenshot"}` and look at the still.
    The product should be bright, the backdrop even, and the rim light
    visible on the product's back edge. If the backdrop is brighter than
    the product, lower the HDRI strength or raise the key energy.
11. **Save the studio as a reusable starting file.** Save the .blend as
    `studio_start.blend`. For each new product, open this file and use
    Save As immediately, so the template stays clean. Write the Poly
    Haven credit into the file's project notes: "Studio HDRI and ground
    texture: Poly Haven".
12. **Shoot the product.** With the product on the mark, hand the shot
    to `blender-turntable` for a rotating product video, or render stills
    from this camera. Encode video with the `ffmpeg` skill:
    `ffmpeg -framerate 24 -i frame_%04d.png -c:v libx264 -pix_fmt yuv420p out.mp4`

## Check it worked

- `list_scene_items` shows Ground, Backdrop, Key, Fill, Rim, a world
  HDRI, Product_Mark, and Camera, each with a clear name.
- The test still shows the stand-in product bright against an even
  backdrop, with a visible rim edge and soft shadows on the ground.
- Film transparent is off, so the backdrop renders as the background.
- `studio_start.blend` exists on disk and opens with the full set intact.
- The project notes name Poly Haven as the source of the HDRI and the
  ground texture.

## Limits

- This studio suits one product at a time. Two products need a wider
  ground plane, a wider backdrop, and the key light pulled back, or one
  of them falls into shadow.
- The backdrop is two flat planes, so a very low camera angle can show
  the seam where they meet. Keep the camera near product height or
  above, and check the test still before a long render.
- Eevee area-light shadows are softer and less exact than Cycles. Hard,
  physically exact shadows are a Cycles opt-in with a longer render time
  on this CPU-only laptop, not a default.
- A shiny product reflects the backdrop and the lights. If an unwanted
  bright stripe appears on it, rotate the product on the mark first; do
  not rebuild the lights for one reflection.
