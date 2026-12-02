---
name: blender-clothing
description: "Make game clothing in Blender from the body mesh: fitted garments with ease and thickness, skin-weight transfer, body masking under outfits, cloth-sim draping, morphs that follow the body, and a poke-through check in every pose."
---

# Clothing

Game clothing starts from the body, not from scratch: a fitted garment is the body surface copied outwards with ease, given thickness, skinned with the body's weights, and checked in motion so it never pokes through. Loose garments get their folds from a cloth simulation on the body, then the simulated result is retopologised into the game mesh and the folds are baked into a normal map.

## When to use this skill

- A character needs a shirt, pants, armour, or a layered outfit.
- A garment pokes through the body in some poses, or floats off it.
- An outfit must be swappable, or follow body morphs such as fat, thin, muscle or breathing.

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. The body must already be rigged (`blender-character-rigging`) and its scale applied: garment offsets and thickness are in metres, so an unapplied body scale makes every offset wrong. Cloth settings are `blender-simulation`; baking folds into normal maps is `blender-texture-baking`.

## 1. Build a fitted garment from the body

Copy the body region the garment covers, push it out along the vertex normals by the ease, and add thickness with a Solidify modifier. A body vertex group or a world-space height band selects the region: the torso group for a shirt, a height band from the waist to the ankles for pants. Ease is the air between body and cloth: 5–10 mm for fitted cotton, 10–20 mm for jackets, 15–30 mm for armour. Thickness is 2–4 mm for fabric, 5–10 mm for leather and armour, growing outwards. UVs carry over from the body, which is one reason to start from it.

```python
import bpy
body = bpy.data.objects["Body"]
bpy.context.view_layer.objects.active = body
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='DESELECT')
bpy.ops.object.vertex_group_set_active(group="Torso")
bpy.ops.object.vertex_group_select()
bpy.ops.mesh.duplicate()
bpy.ops.mesh.separate(type='SELECTED')
bpy.ops.object.mode_set(mode='OBJECT')
shirt = bpy.context.active_object
shirt.name = "Shirt"
for v in shirt.data.vertices:
    v.co += v.normal * 0.01
solid = shirt.modifiers.new(name="Thickness", type='SOLIDIFY')
solid.thickness = 0.003
solid.offset = 1.0
```

## 2. Skin the garment

Copy the weights from the body: the same bones, the same influences. Transfer by nearest surface, then clean — limit to 4 influences, normalise, drop weights below 0.001. Loose parts such as skirts and coats get smoother weights and extra bones of their own. Add the body's Armature modifier and parent the garment to the rig.

```python
import bpy
body = bpy.data.objects["Body"]
shirt = bpy.data.objects["Shirt"]
bpy.context.view_layer.objects.active = shirt
mod = shirt.modifiers.new(name="DataTransfer", type='DATA_TRANSFER')
mod.object = body
mod.use_vert_data = True
mod.data_types_verts = {'VGROUP_WEIGHTS'}
mod.vert_mapping = 'POLYINTERP_NEAREST'
mod.layers_vgroup_select_src = 'NAME'
mod.layers_vgroup_select_dst = 'NAME'
bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL')
bpy.ops.object.vertex_group_clean(group_select_mode='ALL', limit=0.001)
arm = shirt.modifiers.new(name="Armature", type='ARMATURE')
arm.object = bpy.data.objects["RIG_Body"]
shirt.parent = bpy.data.objects["RIG_Body"]
```

## 3. Hide the body underneath

Delete the body faces under the garment, or mask them: deleting saves triangles and stops poke-through, masking keeps the body whole for other outfits. Keep one ring of skin under cuffs and collars so no gap shows at the edges. For swappable outfits, one mask per outfit on the body, toggled per outfit; for export, delete the hidden faces on a body copy instead of shipping masks the engine may ignore.

```python
import bpy
body = bpy.data.objects["Body"]
shirt = bpy.data.objects["Shirt"]
bpy.context.view_layer.objects.active = body
mask = body.modifiers.new(name="Mask_Shirt", type='MASK')
mask.vertex_group = "Hidden_Shirt"
mask.invert_vertex_group = True
```

The `Hidden_Shirt` vertex group is the garment's region on the body, shrunk by one ring so the mask edge sits under the cloth, not at its hem.

## 4. Drape loose garments

For loose cloth, simulate on the body in its rest pose (A-pose or T-pose) with classic cloth: cotton-like settings, the top edge pinned, the body as a collider at a few millimetres, 30–60 frames to settle. Then apply the drape as the garment shape — or as a shape key if the drape is only needed in one pose — retopologise it into clean, even quads with loops at the joints, and bake the folds into a normal map so the low mesh stays light.

## 5. Layered clothing and morphs

Layer from the skin out: underwear or base, shirt, vest, jacket, armour. Each layer offsets from the one below it, and every layer copies its weights from the body, never from the layer below: layers skinned from the same body move together, and mismatched weights are what make layers interpenetrate in motion. For body morphs, give the garment a same-named shape key per body shape key, bound in the rest pose and baked as a key per morph, so the engine drives body and garment keys together. A 30% body morph without a matching garment key pokes through; with it, it does not.

## 6. Poke-through check

Check in the poses the character will actually use, not just the rest pose: pose the rig, then test whether the garment still covers the body. The rule is simple — for each covered body vertex, the garment must sit outside the body surface along the body normal, with a gap of at least 0.5 mm. Anything closer, or any body vertex that ends up outside the garment, is poke-through. Fix it by easing the garment out, smoothing the body there, tweaking the weights, or hiding the body faces under it.

```python
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
body = bpy.data.objects["Body"]
shirt = bpy.data.objects["Shirt"]
deps = bpy.context.evaluated_depsgraph_get()
shirt_eval = shirt.evaluated_get(deps)
bvh = BVHTree.FromObject(shirt_eval, deps)
poke = 0
for v in body.data.vertices:
    world = body.matrix_world @ v.co
    direction = (body.matrix_world.to_3x3() @ v.normal).normalized()
    hit, normal, index, dist = bvh.ray_cast(world + direction * 0.1, -direction)
    if hit is not None and dist > 0.1 - 0.0005:
        poke += 1
print("poke-through verts:", poke)
```

This casts from 10 cm outside the body inward along each body normal: a hit at or beyond the body vertex itself means the garment sits within 0.5 mm of the skin, or inside it. A ray that hits no garment means that vertex is uncovered and is ignored. It reads the evaluated pose, so run it after posing the rig.

## Check it worked

- The garment covers its region in the rest pose and in every stress pose, with no poke-through and no floating hem.
- Weights match the body: same bones, at most 4 influences, normalised.
- The body under the garment is masked or deleted, with one ring of skin kept at cuffs and collars.
- Layers move together through the full pose range; morphs drive body and garment keys together.
- `blender-asset-qa` passes on the finished garment: no z-fighting with the body, no floating parts, no flipped normals.

## Limits

- A garment built from the body inherits the body's UVs and topology flow; a loose, patterned garment still needs retopology and its own unwrap (`blender-retopology-uv`).
- Cloth draping is a simulation: it needs the body's collision mesh at a modest resolution, and it is slow on this CPU, so drape at low quality first and raise it only for the final pass.
- Roblox layered clothing needs its own inner and outer cage meshes built from the official template cages; this skill builds the garment, not the cages.
