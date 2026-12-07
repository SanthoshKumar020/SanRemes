---
name: blender-texture-baking
description: "Bake texture maps in Blender with Cycles: high-to-low normal maps with a cage or extrusion, AO, curvature, ID and thickness, ORM packing, and procedural materials baked to game texture sets."
---

# Texture Baking (Cycles)

Baking transfers detail from a high-poly mesh — or from a procedural material — onto texture maps a low-poly mesh can wear in an engine. Most bake bugs come from preparation, not from the bake settings, so the checklist comes first. Baking runs in Cycles, not Eevee: Cycles is opt-in in this pack because it is slow on a CPU with no GPU, so bake at low resolution first and raise it only for the final pass.

## When to use this skill

- High-poly sculpt detail must become a normal map on the game mesh.
- A procedural material must become textures for an engine.
- A bake shows waviness, skewing, seams, black areas, or ghosting from a neighbouring part.

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. The low poly needs finished UVs (`blender-retopology-uv`): unwrapped, no overlaps (stacked or mirrored islands moved +1 U during the bake), padding of at least 8 px at the bake resolution, scale applied. Run `blender-asset-qa` on the low and the high first, because flipped normals and floating chunks produce most bake garbage. Baking needs Cycles; on this laptop keep samples and resolution modest and the domain small.

## 1. Preparation checklist

1. **Low poly:** UVs unwrapped, no overlaps, padding at least 8 px at the bake resolution, scale applied.
2. **Hard edges are UV seams** on the low poly. Use smooth shading with the bake handling gradients, or hard edges split at seams. Never put a hard edge inside a UV island.
3. **Triangulate the low poly the same way the engine will**, or export the triangulated mesh. Mismatched triangulation shows as shading seams.
4. **High poly** covers the low completely and pokes out of it only a little. Floaters (bolts, panel details) can hover just above the surface, but must stay within the extrusion distance.
5. **Names:** `X_low` and `X_high` pairs. Bake per part, or explode the parts apart (move each pair along an axis) so neighbouring parts do not project onto each other, then put them back.
6. Apply modifiers on the high poly as needed. Multires and subdivision are evaluated automatically.

## 2. Rays: extrusion versus cage

Extrusion pushes the ray origin outward from the low surface; it must be greater than the farthest distance the high poly sticks out of the low. The default is 2% of the low's diagonal, and the maximum ray distance is twice the extrusion. A cage is a copy of the low with the same topology, inflated outward: use it when uniform extrusion fails (sharp concave corners, thin parts), and edit the cage locally where rays miss. Too small an extrusion gives holes or missing details; too large gives other parts of the mesh projecting in (intersections, ghosting).

## 3. Bake the maps

Create the target images with the right colour spaces first, make the image the active Image Texture node in every material of the low object, then bake. The target image must be the active node in every material, or the bake writes nowhere. Images are not saved automatically: save each one, or packed and internal images disappear on reload. Baking uses the active UV map.

```python
import bpy
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 64
scene.cycles.use_denoising = False
low = bpy.data.objects["SM_Crate"]
high = bpy.data.objects["Crate_high"]
bpy.context.view_layer.objects.active = low
low.select_set(True)
high.select_set(True)
img = bpy.data.images.new(name="T_Crate_N", width=2048, height=2048, alpha=True)
img.colorspace_settings.name = 'Non-Color'
for mat in low.data.materials:
    node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = img
    mat.node_tree.nodes.active = node
scene.render.bake.use_selected_to_active = True
scene.render.bake.cage_extrusion = 0.02
scene.render.bake.margin = 16
scene.render.bake.use_cage = False
bpy.ops.object.bake(type='NORMAL')
img.save_render(filepath="//textures/T_Crate_N.png")
```

Map guide:

| Map | Colour space | Notes |
|---|---|---|
| Normal | Non-Color, tangent, OpenGL (DirectX for Unreal) | 16-sample anti-aliasing is plenty; 8-bit PNG is fine for games |
| AO | Non-Color | 64–256 samples; bake with the high only, unless contact AO is wanted |
| Curvature | Non-Color, 0.5 is flat | derived from the baked normal: convex white, concave dark; drives edge wear |
| ID | sRGB | one flat colour per high-poly material; use materials as masks |
| Thickness | Non-Color | AO with inside rays; dark is thin; for SSS and translucency masks |
| Base colour, metallic, opacity | via emission override | reads the Principled inputs of the source materials, including procedural chains |
| Roughness, emit, combined | native Cycles passes | combined is the lit result: lightmaps, stylised looks |
| Position | float | gradient masks |

ORM packing is R: AO, G: Roughness, B: Metallic — the glTF and Unreal standard. Unity packs differently; check the target engine before packing. Self-bake (procedural material to textures, no high mesh) bakes base colour, roughness, metallic and normal from the low object alone. Vertex colours bake with the target set to vertex colours, useful for mobile. Lightmaps bake `combined` onto a second UV set with the scene lights.

## 4. Fixing common artefacts

| Symptom | Cause | Fix |
|---|---|---|
| Wavy lines on cylinders | low poly too low, smoothing gradients | add segments, use a cage, or more support on the low |
| Skewed details (bolts lean) | ray direction follows the averaged low normals | hard edges plus seams, a cage, or bake the floater separately |
| Black or garbage areas | rays miss or hit the back faces | raise extrusion, fix flipped normals (`blender-asset-qa`), check high coverage |
| Seams visible in engine | margin too small, hard edge without a seam, different tangents | margin at least 16 px at 2k, seams at hard edges, export tangents |
| Details from a neighbouring part | parts too close | explode the bake, or bake per object pair |
| Inverted green look in engine | OpenGL versus DirectX mismatch | DirectX for Unreal, or flip green in the texture importer |
| Stepping or banding | 8-bit with large flat gradients | bake to 16-bit (float buffer) and dither on export |

Multires (no separate high object): bake with `use_multires`, type `NORMALS`, `DISPLACEMENT` or `VECTOR_DISPLACEMENT`, and `use_lores_mesh` set; the viewport level is the low, the sculpt level is the high.

## Check it worked

- Every target image is saved on disk with the right name, size, and colour space (normal, AO, curvature and thickness Non-Color; ID and base colour sRGB).
- The low mesh wearing the maps matches the high mesh in the viewport: no waviness, no skew, no black patches, no seams at the UV borders.
- The ORM pack reads correctly in the target engine: roughness and metallic in the right channels.
- The bake re-runs identically after a reload, because the images are saved files, not internal buffers.

## Limits

- Baking runs in Cycles on this CPU: a 2k normal map at 64 samples is the practical default, and a 4k multi-map bake is an overnight-scale job on this machine. Test at 512 or 1k first.
- Baking cannot fix a bad low poly. Waviness and skewing are mesh problems, and the fix is in the mesh, not in the bake settings.
- The target image must be the active Image Texture node in every material of the low object. Miss one material and that part bakes nothing.
- The Cycles texture cache does not affect bake results. Do not chase it when a bake looks wrong.
