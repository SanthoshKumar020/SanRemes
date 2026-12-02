---
name: blender-character-rigging
description: "Rig a character in Blender with Rigify: fit the metarig, generate the control rig, skin with heat weights, stress-test the deformation, and build a clean game skeleton for Unity, Unreal or Roblox."
---

# Character Rigging

Rig a character mesh so it can be posed and animated. The route is Rigify, the rigging addon bundled with Blender: a metarig is fitted to the mesh, Rigify generates a control rig from it, the mesh is skinned to the deform bones, and the result is stress-tested before any animation starts. A separate, clean game skeleton is built for export, because the control rig is for animators, not engines.

## When to use this skill

- A character mesh needs a rig: posing, animation, or export to a game engine.
- Skin weights are wrong: collapsing elbows, candy-wrapped forearms, a sunken shoulder, a creasing hip.
- A rigged character needs a Unity Humanoid, Unreal, or Roblox R15 skeleton for export.

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. The mesh must be ready before rigging: scale applied, facing −Y, feet at Z=0, centred on X=0, symmetric, in a T-pose or an A-pose (an A-pose, arms 30–45° out, deforms shoulders better). Run `blender-asset-qa` on the mesh first; a non-manifold or intersecting mesh fails skinning later. Rigify ships with Blender but must be enabled: Edit → Preferences → Add-ons → Rigify. Faces and shape keys are `blender-facial-shapekeys`; animation is `blender-animation`.

## 1. Fit the metarig

Add a human metarig and fit its joints to the mesh. The metarig is only a template: the fit step only scales it, so place every joint by hand in X-ray against the mesh. Joints sit at the pivot of rotation, inside the volume, not on the surface. The elbow needs a slight bend backwards and the knee a slight bend forwards, or the IK solver bends them the wrong way. Symmetrise when one side is placed.

```python
import bpy
bpy.ops.object.armature_human_metarig_add()
metarig = bpy.context.active_object
metarig.name = "META_Body"
```

If the operator name differs on the installed version, look it up with `bpy_api_lookup` instead of guessing; the metarig add operators live under `object.armature_*_metarig_add`. In Edit Mode, move the bones so each joint sits at its pivot: shoulders inside the shoulder mass, elbows at the elbow, wrists at the wrist, hips at the hip joint, knees at the knee, ankles at the ankle. Then symmetrise and check the bone roll: mirrored bones need mirrored roll, and limbs need a consistent roll, or the generated rig twists.

```python
import bpy
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.armature.symmetrize()
bpy.ops.armature.calculate_roll(type='GLOBAL_POS_Z')
bpy.ops.object.mode_set(mode='OBJECT')
```

## 2. Generate the control rig

Generate with the metarig selected and active; the generate operator needs that, and a context override is not enough. The result is a `RIG_Body` control rig: FK/IK switching, IK/FK snapping, tweak bones, and bone collections for the FK chain, the IK chain, and the deform bones. Keep the metarig in the file; regenerating after a joint move is cheaper than fixing a generated rig by hand.

```python
import bpy
bpy.context.view_layer.objects.active = bpy.data.objects["META_Body"]
bpy.data.objects["META_Body"].select_set(True)
bpy.ops.pose.rigify_generate()
rig = bpy.context.active_object
rig.name = "RIG_Body"
```

## 3. Skin the mesh

Skinning binds the mesh to the deform bones. The standard route is automatic heat weights: parent the mesh to the armature with automatic weights. "Bone Heat Weighting: failed to find solution" means the mesh is non-manifold, has intersecting parts, or is at a tiny scale; fix the mesh first (see `blender-asset-qa`), and only then fall back to a voxel-proxy transfer — a second, clean, closed copy of the mesh that takes the weights and transfers them back by nearest surface. Never weight to control or mechanism bones: only the `DEF-` bones deform the mesh.

```python
import bpy
mesh = bpy.data.objects["Body"]
rig = bpy.data.objects["RIG_Body"]
bpy.context.view_layer.objects.active = rig
mesh.select_set(True)
rig.select_set(True)
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
```

Then clean the weights: at most 4 influences per vertex for mobile and Roblox, 8 at most on PC when the engine supports it; always normalised; weights below 0.01 removed. The rules that matter: a smooth falloff across each joint, roughly a 50/50 blend at the joint line fading over one or two edge loops (a hard 1/0 cut shows a crease, too wide a blend gives rubbery limbs); the outer side of elbows and knees weighted to the upper bone longer so the joint keeps its volume; the shoulder blending clavicle, upper arm and spine; the thigh–pelvis blend tight at the front and soft at the back; the head rigid — 100% head bone above the jawline — with a smooth neck blend; rigid props such as helmets and armour plates weighted 100% to a single bone so they never stretch. Paint one side and mirror, or work with X-mirror on.

```python
import bpy
mesh = bpy.data.objects["Body"]
bpy.ops.object.mode_set(mode='OBJECT')
bpy.context.view_layer.objects.active = mesh
bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL')
bpy.ops.object.vertex_group_clean(group_select_mode='ALL', limit=0.01)
bpy.ops.object.vertex_group_mirror(all_groups=True, flip_group_names=True, use_topology=False)
```

## 4. Stress-test the deformation

Pose the rig to its extremes and look at the mesh: arms raised above the head, elbows bent hard, knees bent hard, hips twisted. Fix collapsing elbows, candy-wrapped forearms, sunken shoulders and hip creases with weight edits first. What weights cannot fix needs a corrective shape key driven by the bone's rotation; see `blender-facial-shapekeys` for the driver pattern. Check the result with a viewport screenshot at each extreme pose, not just the rest pose.

## 5. Build the game skeleton

Engines do not want the control rig. Build a clean skeleton from the deform bones: a root bone at the origin, Y-forward, carrying no weights and used for root motion, plus the deform bones in a clean hierarchy with the `DEF-` prefix stripped. Constrain it to the control rig, retarget the meshes to it, animate with the control rig, then bake to the game skeleton and export that; see `blender-animation` for the bake step.

- **Unity Humanoid:** Hips → Spine → Chest → Neck → Head, plus limbs; a T-pose bind pose.
- **Unreal:** retarget to the UE5 Mannequin with the IK Retargeter; matching bone names (`pelvis`, `spine_01`, `thigh_l` and so on) speed up chain mapping. No leaf bones.
- **Roblox R15:** a fixed hierarchy and names (`LowerTorso`, `UpperTorso`, `LeftUpperArm` and so on), `Root > HumanoidRootNode > LowerTorso`, no weights on the root, at most 4 influences. Build it from the official Roblox Blender template rather than from Rigify.

## Check it worked

- The generated rig poses the mesh; FK and IK both move the limbs the right way.
- No vertex has more than 4 influences (8 on PC), weights are normalised, and nothing below 0.01 remains.
- Arms raised, elbows bent, knees bent, hips twisted: no collapsing volume, no candy-wrapping, no crease that reads as a hole.
- The game skeleton has a root at the origin, deform bones only, and no control or mechanism bones.

## Limits

- Rigify generates a film-style control rig; the game skeleton is a separate build, and baking control-rig animation onto it is a `blender-animation` step.
- Automatic heat weights fail on non-manifold, intersecting, or tiny-scale meshes. The mesh must be fixed first; there is no weight step that rescues a broken mesh.
- Corrective shape keys are sculpted fixes, not automatic: each one is hand work on one joint at one bend angle.
- This skill rigs bodies. Faces are `blender-facial-shapekeys`, clothing is `blender-clothing`, hair is `blender-hair-grooming`.
