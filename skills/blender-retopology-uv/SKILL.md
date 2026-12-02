---
name: blender-retopology-uv
description: "Turn a sculpt, scan or AI mesh into a clean game mesh in Blender: automatic retopology, deformation edge flow, seams and unwrapping, pixel-margin packing, and texel density that matches the rest of the scene."
---

# Retopology & UVs

Sculpts, scans, and AI-generated meshes are dense, triangulated, and unusable as game or animation meshes. Retopology rebuilds them as clean quads with edge flow that deforms, and UVs lay them flat so textures and bakes have somewhere to go. The two jobs belong together: a mesh with good topology and bad UVs bakes badly, and a mesh with good UVs and bad topology deforms badly.

## When to use this skill

- A sculpt, scan, or AI mesh must become a game mesh or an animatable character.
- UVs are missing, stretched, overlapping, or at the wrong texel density.
- A bake shows seams because hard edges are not UV seams, or islands are packed without margin.

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. Run `blender-asset-qa` on the source first: retopology cannot fix flipped normals or floating chunks, and the bake that follows will show both. Baking the result is `blender-texture-baking`.

## 1. Retopology: automatic

Automatic retopology makes a `<name>_low` mesh and leaves the source hidden. Pick the method by the asset:

| Method | Use for | Notes |
|---|---|---|
| Quadriflow | organic props, static characters, scans | clean quads. Voxel-remeshes first so the input is manifold; UVs are lost, re-unwrap after |
| Decimate | background props, LODs, AI-generated meshes | keeps UVs and shape, gives triangles. Fast |
| Planar dissolve | hard-surface CAD and boolean results | dissolves flat areas; keeps seams, sharp edges, material borders, and UV borders |

```python
import bpy
sculpt = bpy.data.objects["Sculpt"]
bpy.context.view_layer.objects.active = sculpt
sculpt.select_set(True)
bpy.ops.object.mode_set(mode='OBJECT')
decimate = sculpt.modifiers.new(name="Decimate", type='DECIMATE')
decimate.decimate_type = 'COLLAPSE'
decimate.ratio = 0.1
bpy.ops.object.modifier_apply(modifier=decimate.name)
sculpt.name = "Sculpt_low"
```

Quadriflow is an operator, not a modifier: look it up with `bpy_api_lookup` on the installed version (`object.quadriflow_remesh` on 5.x) and run it with the target tri count. It voxel-remeshes first, so the input must be manifold; retry on the source if that fails.

## 2. Retopology: manual edge flow

Automatic retopology is not good enough for a deforming hero mesh, because the edge flow below matters. Manual retopology builds a new mesh over the sculpt with a Shrinkwrap modifier (Project mode, target the sculpt), snapping to faces, the source shown in a different viewport colour or X-ray. Clean the loops with the LoopTools relax and space-evenly operators.

Edge flow rules for deforming meshes:

- Concentric loops around the eyes and mouth (at least 3 rings). The nasolabial loop flows from the nose wing to the mouth corner.
- Three loops at every bending joint (elbow, knee, finger knuckles), plus a loop on each side to keep volume. The shoulder needs extra loops for raising the arm.
- Keep poles (3- or 5-edge verts) out of bending areas. Put them on flat, stiff regions such as the chest or the back of the skull.
- Distribute quads evenly, with density where deformation and silhouette need it. Use triangles only in hidden, non-deforming spots.

Character tri budgets in 2026: mobile 5–15k, Roblox body at most 10.7k total, console and PC third-person 30–80k, hero and cinematic 100k and up. Check the target in `game-model-pipeline` before choosing a count.

## 3. UVs

Seams first, unwrap second, pack third. Hide seams where they will not be seen (under arms, inner legs, back of the head, under parts), follow hard edges, cut cylinders on the back side. Rule for game meshes: every hard edge (above roughly 60°) must be a UV seam, or the normal map shows artefacts. Unwrap with Angle Based on marked seams, Minimum Stretch (least distortion on organics), or Smart UV Project for hard-surface and automatic work. Straighten rectangular islands so trims and pixel grids line up. Then average island scale and pack with a margin in pixels: 2k texture, 8 px; 4k, 16 px; mobile 1k, 4 px. The tightest pack is slow headless, so use the fast axis-aligned pack while iterating.

```python
import bpy, bmesh
import math
low = bpy.data.objects["Sculpt_low"]
mesh = low.data
bm = bmesh.new()
bm.from_mesh(mesh)
limit = math.radians(60)
for e in bm.edges:
    if len(e.link_faces) == 2:
        angle = e.link_faces[0].normal.angle(e.link_faces[1].normal)
        if angle > limit:
            e.smooth = False
            e.seam = True
bm.to_mesh(mesh)
bm.free()
bpy.context.view_layer.objects.active = low
low.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.unwrap(method='ANGLE_BASED')
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=0.01)
bpy.ops.object.mode_set(mode='OBJECT')
```

## 4. Texel density

Texel density is texture pixels per metre of surface, and everything in the same scene should share one density — hero assets within twice that. Measure it, then set it; if the islands do not fit in 0–1 at the chosen density, change the texture resolution or the density. Targets in px/m: first-person hero and weapons 1024–2048, first-person environment 512–1024, third-person games 512 on console and PC and 256 on mobile, top-down and strategy 128–256, Roblox roughly 256–512 per texture. Keep the spread within an asset at 1.3 or below. Apply the scale before measuring, or the density reads wrong.

## 5. Special cases

- **Mirrored or stacked UVs** save space but break unique bakes. Move the duplicate islands exactly +1 U (outside 0–1) during baking, then move them back. Their normal maps must be mirror-safe.
- **Lightmap UV2:** no overlaps, every island inside 0–1, generous margin. Unreal and Unity can generate their own; ship one only if the engine pipeline wants it. Keep UV0 active for texturing.
- **UDIMs** (film and hero): islands in tiles 1001 and up, one U offset per tile. Game engines mostly do not support UDIMs.
- **Trim sheets:** unwrap the strips, then scale and move the islands onto the trim rows. Islands may exceed 0–1 in U for tiling.
- **Roblox:** exactly one UV set, all inside 0–1. Overlaps are allowed.

## Check it worked

- The low mesh is all quads except hidden, non-deforming triangles, with three loops at every bending joint and poles out of the bending areas.
- Every hard edge above 60° is a UV seam, and the unwrap shows no stretching on the visible surfaces.
- Islands are packed inside 0–1 with the right pixel margin, and the texel density spread within the asset is 1.3 or below.
- `blender-asset-qa` reports no zero-area UV faces and no overlap on the finished mesh.

## Limits

- Automatic retopology never matches hand-built edge flow on a deforming hero mesh. Use it for static and background assets, and hand-retopologise the hero.
- UV operators run in Edit Mode and act on selected faces: select everything first, or the unwrap covers only the selection.
- On Blender 5.0 and later, UV selection is shared across UV maps; old loop-UV selection code fails. Look the call up on the installed version.
- Mirrored UVs and UDIMs are pipeline choices, not defaults: pick them per engine, per asset, and say which was chosen.
