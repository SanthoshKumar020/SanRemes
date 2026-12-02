---
name: blender-asset-qa
description: "Review any Blender mesh or asset before it ships: run the numbers check for z-fighting, floating parts, bad normals, non-manifold edges, duplicate verts, UV problems and skin-weight errors, then look at it from every angle."
---

# Asset QA (Review Gate)

Never assume a generated or edited mesh is correct. Check it with numbers, then look at it. This skill is the gate at the end of every modelling, rigging, clothing, or export task in the pack: nothing is done until it passes. Errors must be fixed and re-checked until the check passes; each warning must be either fixed or explicitly accepted, with the reason reported to the person.

## When to use this skill

- Before calling any modelling, export, or delivery task done.
- After generating, editing, or importing a mesh — including AI-generated and downloaded assets.
- When a bake, an export, or a render shows artefacts and the cause is unknown.

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. Run the numbers check on the evaluated mesh (modifiers applied in the evaluation), because that is what gets exported; use the base mesh only when a modifier itself is suspected. Pick a profile: `game` (default), `render` (lenient), `print` (watertight required), or `roblox` (20k tris per mesh, watertight, no n-gons, at most 4 influences per vertex).

## 1. The numbers check

Run one script that checks every target object together and prints one compact report: tris per object, and every finding with the object and the count. Fix every error, then re-run until it passes.

```python
import bpy, bmesh
from mathutils.kdtree import KDTree

def check_object(obj):
    findings = []
    if obj.type != 'MESH':
        return findings
    sx, sy, sz = obj.scale
    if abs(sx - 1.0) > 0.001 or abs(sy - 1.0) > 0.001 or abs(sz - 1.0) > 0.001:
        findings.append("unapplied scale %s" % (tuple(round(s, 3) for s in obj.scale),))
    if min(sx, sy, sz) < 0:
        findings.append("negative scale (flips normals on export)")
    mesh = obj.data
    if not mesh.materials or any(m is None for m in mesh.materials):
        findings.append("faces on an empty material slot")
    if not mesh.uv_layers:
        findings.append("no UV map")
    bm = bmesh.new()
    bm.from_mesh(mesh)
    nonmanifold = sum(1 for e in bm.edges if not e.is_manifold)
    if nonmanifold:
        findings.append("%d non-manifold edges" % nonmanifold)
    boundary = sum(1 for e in bm.edges if e.is_boundary)
    if boundary:
        findings.append("%d boundary edges (open holes)" % boundary)
    degenerate = sum(1 for f in bm.faces if f.calc_area() < 1e-8)
    if degenerate:
        findings.append("%d degenerate faces" % degenerate)
    ngons = sum(1 for f in bm.faces if len(f.verts) > 4)
    if ngons:
        findings.append("%d n-gons" % ngons)
    loose = sum(1 for v in bm.verts if v.is_wire)
    if loose:
        findings.append("%d loose verts" % loose)
    size = len(bm.verts)
    kd = KDTree(size)
    for i, v in enumerate(bm.verts):
        kd.insert(v.co, i)
    kd.balance()
    dups = 0
    for i, v in enumerate(bm.verts):
        for co, index, dist in kd.find_range(v.co, 0.0001):
            if index > i:
                dups += 1
                break
    if dups:
        findings.append("%d duplicate verts within 0.1 mm" % dups)
    bm.free()
    tris = sum(len(f.verts) - 2 for f in mesh.polygons)
    if obj.name.startswith("SM_"):
        lowest_z = min((obj.matrix_world @ v.co).z for v in mesh.vertices)
        if lowest_z < -0.001 or lowest_z > 0.05:
            findings.append("lowest point at z %s (asset floats or sinks)" % round(lowest_z, 4))
    return tris, findings

for name in ["Body", "Head", "Hat"]:
    obj = bpy.data.objects.get(name)
    if obj is None:
        print(name, "not in scene")
        continue
    tris, findings = check_object(obj)
    print(name, "tris:", tris, "|", "; ".join(findings) if findings else "pass")
```

Replace the object list with the real asset names from the scene; check them with `list_scene_items` first. The duplicate-vert check is the expensive one: above 300k tris, check high-poly sources per part instead of the whole asset at once.

## 2. What each finding means

| Finding | Cause | Fix |
|---|---|---|
| Z-fighting between two surfaces | two surfaces facing the same way within 1 mm that overlap | delete the hidden duplicate, offset one by 2–5 mm along the normal, or boolean/merge them |
| Back-to-back faces | faces touching with opposite normals (boxes glued face-to-face) | delete the hidden faces: wasted tris and bake artefacts |
| Floating part | an island or object not touching any other part | move it to make contact, bridge it, or join and merge. If floating is intended (sparks, UI), check it separately |
| Enclosed part | a part fully inside another, not touching (eyes, internal mechanics) | usually fine. Confirm it is intended |
| Inside-out island | a closed part with normals pointing in | recalculate normals with `inside=False` on that part |
| Inconsistent normals | neighbouring faces wound in opposite directions | recalculate normals; if it persists, look for non-manifold seams |
| Non-manifold or wire edges | more than 2 faces per edge, or stray edges | dissolve or delete the extra faces; delete loose geometry |
| Boundary edges | open holes (bad for print, Roblox, and bakes) | fill the holes or cap them |
| Degenerate faces, zero-length edges | collapsed geometry | dissolve degenerate geometry at a 0.0001 threshold |
| Duplicate verts | unwelded seams | merge by distance at 0.0001; check UV seams after |
| N-gons | faces with more than 4 sides | triangulate or quadrangulate locally; n-gons are fine only on flat hard-surface faces that never deform |
| Unapplied or negative scale | object transform | apply rotation and scale; negative scale flips normals on export |
| No UV map, zero-area UV, overlap | missing or bad unwrap | `blender-retopology-uv` |
| Unweighted verts, more than 4 influences | skinning | `blender-character-rigging` |
| Ground Z not 0 | asset floats or sinks | move the origin to the bottom and set Z to 0 (props) |
| Normal, roughness, metal or AO map tagged as colour | wrong colour space | set the image to Non-Color (`is_data`); base colour and emission stay sRGB |
| Missing texture file | broken path, unpacked | relink or pack the image |

Z-fighting is not in the script above: it needs a distance check between surfaces, so test it with the viewport — two surfaces at the same depth flicker as the camera moves — or with a raycast between the suspect pair. Raise the check distance to 5 mm for large environment scenes, lower it to 0.2 mm for tiny jewellery.

## 3. The visual check, always

Numbers miss what eyes catch. Take a viewport screenshot of the targets from several angles, once in solid or material shading and once in wireframe; use X-ray for internals. Colour one object per colour if detached pieces need to stand out. Then check by hand what no script judges: the silhouette and proportions at the target camera distance against references and real-world size; shading artefacts such as smoothing on hard edges (needs sharp edges or weighted normals) and pinching at poles on curved surfaces; intersections that look wrong even though the parts are attached; interior or hidden geometry that wastes tris; deformation at the extremes (elbow 140°, knee 150°, shoulder raised); and whether each part got the material it was meant to get, not just a material.

## Check it worked

- The numbers check prints `pass` for every target object, with tris per object reported.
- Every warning is fixed or explicitly accepted with a reason the person has seen.
- Viewport screenshots from several angles, in solid and wireframe, show no floating part, no flicker, and no shading artefact.
- The asset survives the next step — bake, export, or render — without a new failure traced back to the mesh.

## Limits

- This skill checks the mesh, not the art: proportions, style, and whether the asset looks right are a human judgement, and this skill says so rather than passing them silently.
- The duplicate-vert and z-fight checks are the slowest; on very dense meshes, check per part.
- A passing QA does not mean the asset fits its engine budget: tri, material, texture and bone budgets are `game-model-pipeline`.
