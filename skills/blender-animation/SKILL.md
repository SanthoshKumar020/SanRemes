---
name: blender-animation
description: "Animate in Blender beyond a single clip: keyframe blocking to polish, slotted actions and the channelbag API, loop pop and hitch checks, baking a control rig to a game skeleton, root motion, and mocap or BVH retargeting."
---

# Animation

This skill is general animation: keyframing a rig, structuring actions and clips, checking loops, baking a control rig down to an export skeleton, and retargeting mocap. Camera moves are the `blender-*-shot` and `blender-*-loop` skills; Mixamo import is `blender-toolkit` section 6 (this skill takes over once the Mixamo action is in the file); the rig itself is `blender-character-rigging`.

## When to use this skill

- A rig must be keyframed: a walk, an idle, an attack, a gesture.
- An animation must loop cleanly, or an existing loop pops at the seam.
- A control-rig performance must be baked onto the game skeleton for export.
- Mocap or a BVH file must be retargeted onto a different rig.
- A clip needs root motion, or an in-place version of a travelling clip.

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. Author at 30 fps (or 24) and set `scene.render.fps` before importing mocap; engines resample from there. Game bones use quaternion rotation: no gimbal lock, smooth interpolation. Do not mix rotation modes between keys on the same bone.

## 1. The 5.x data model

An Action holds slots (one per animated ID) and layers, which hold strips, which hold channelbags, which hold F-curves. A single action can animate several objects — a rig and its camera — through different slots. The old `action.fcurves` no longer exists. The simplest route is still keyframe insertion on a pose bone, which creates the action, the slot, and the channelbag for you. Assign an action and make sure the slot is set; when no suitable slot exists, create one for the object.

```python
import bpy
rig = bpy.data.objects["RIG_Body"]
act = bpy.data.actions.new(name="RIG_Body_Walk")
act.use_fake_user = True
rig.animation_data_create()
rig.animation_data.action = act
slot = act.slots.new(id_type="OBJECT", name=rig.name)
rig.animation_data.action_slot = slot
pb = rig.pose.bones["thigh_L"]
scene = bpy.context.scene
scene.frame_set(1)
pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
pb.keyframe_insert("rotation_quaternion", frame=1)
```

## 2. Keyframe workflow, studio style

Blocking first: key poses on every channel with constant interpolation, on golden frames (contact, down, passing, up for walks). Then breakdowns: in-betweens that define arcs and spacing. Then spline: switch to Bezier, fix spacing in the Graph Editor, clean overshoot — auto-clamped handles avoid overshoot. Then polish: offsets and overlap (follow-through on hair, tails, and cloth bones), arcs, moving holds (never a perfectly frozen character), and contact stability with feet locked by IK. Review with viewport screenshots across the clip, or a Workbench playblast.

```python
import bpy
rig = bpy.data.objects["RIG_Body"]
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'CONSTANT'
scene = bpy.context.scene
for frame in (1, 7, 13, 19, 25):
    scene.frame_set(frame)
    for pb in rig.pose.bones:
        if pb.rotation_mode == 'QUATERNION':
            pb.keyframe_insert("rotation_quaternion", frame=frame)
        pb.keyframe_insert("location", frame=frame)
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'BEZIER'
```

## 3. Loops: pop and hitch checks

One action per clip, named `<Rig>_<Clip>` or just `<Clip>`, with a fake user so it survives saving. Loops need the first and last frames identical: export frames 1 to N and let the engine drop the duplicate, or exclude the last frame. An F-curve Cycles modifier helps preview but does not export, so bake it. Check the loop by comparing the pose at the last frame with the pose at the first, per bone, in degrees and metres (a pop), and the speed across the seam (a hitch). Fix a pop by keying the first-frame values onto the last frame; root travel is kept, not zeroed.

```python
import bpy
import math
from mathutils import Vector
rig = bpy.data.objects["RIG_Body"]
scene = bpy.context.scene
first, last = scene.frame_start, scene.frame_end
worst = 0.0
for pb in rig.pose.bones:
    scene.frame_set(first)
    q1 = Vector(pb.rotation_quaternion)
    scene.frame_set(last)
    q2 = Vector(pb.rotation_quaternion)
    angle = math.degrees(q1.rotation_difference(q2).angle)
    if angle > worst:
        worst = angle
        worst_bone = pb.name
print("worst loop pop:", worst_bone, round(worst, 3), "degrees")
```

## 4. Root motion

The root bone carries the translation (and the yaw); the hips keep the bob and sway. To make a travelling clip in-place, move the hips' ground motion onto the root and zero it on the hips. To bake a control rig onto the game skeleton, sample the evaluated poses: constraints, IK, and drivers are all captured by visual keying. The game skeleton must first be constrained to the control rig (same bone names, or a name map from `blender-character-rigging` section 5). Bake with visual keying, then mute the target's constraints, or they keep overriding the baked keys.

```python
import bpy
scene = bpy.context.scene
target = bpy.data.objects["GAME_RIG_Body"]
bpy.context.view_layer.objects.active = target
target.select_set(True)
bpy.ops.object.mode_set(mode='POSE')
bpy.ops.pose.select_all(action='SELECT')
bpy.ops.nla.bake(frame_start=scene.frame_start, frame_end=scene.frame_end,
                 only_selected=True, visual_keying=True,
                 clear_constraints=False, bake_types={'POSE'})
bpy.ops.object.mode_set(mode='OBJECT')
for pb in target.pose.bones:
    for con in pb.constraints:
        con.mute = True
```

For a production bake, store one baked action per clip with a fake user, plus one muted NLA track per clip so FBX and glTF export every clip. The same bake with the source and target the same rig bakes IK and constraints down to keys on that rig (a self-bake).

## 5. NLA and the pose library

Push actions down as NLA strips to layer and blend clips (blend type Replace, Add, or Combine), and use Tweak mode to edit a strip. Strips need an action slot set when the action has several slots. The pose library stores poses as assets: create a pose asset for hand shapes, face poses, and the T-pose or A-pose rest, and apply or blend it back onto the rig.

```python
import bpy
rig = bpy.data.objects["RIG_Body"]
act = bpy.data.actions["Walk"]
rig.animation_data_create()
track = rig.animation_data.nla_tracks.new()
track.strips.new(name="Walk", start=1, action=act)
```

## 6. Mocap and retargeting

Import BVH with the right scale (0.01 when the file is in centimetres) and update the scene fps; import Mixamo FBX with automatic bone orientation. Retargeting maps each target bone to its source bone's world rotation change from rest, applied on the target's own rest orientation, so rolls, bone axes, and proportions do not matter; the hips travel is scaled by the hips-height ratio. The auto map understands Mixamo names (`mixamorig:LeftUpLeg`), Rigify `DEF-` and `ORG-` names, Unreal and Unity names, and BVH-style names; check the map first and pass an explicit `{target: source}` mapping for anything custom (fingers, props). Rest poses must match — T versus A matters most — so pose the target's rest like the source's first frame. Then clean the mocap: decimate keys (a 0.3–0.5 ratio), smooth with an F-curve Smooth modifier, and fix foot sliding with IK pins before baking.

Any property can be keyed, not just bones: a shape key's value, a material input, a custom property. But a pose must be set with `scene.frame_set(frame)` before `keyframe_insert`, or an evaluation overwrites the pose. Connected bones cannot translate, so the hips and pelvis must be unconnected from the root.

## Check it worked

- The clip plays from blocking to polish with no frozen frames and feet that stay planted where the IK says they should.
- The loop check reports a worst pop under 0.1° and no speed hitch across the seam.
- The baked game-skeleton action plays identically to the control rig, with the target's constraints muted.
- The retargeted clip matches the source motion within a fraction of a degree per bone, and the rest poses agree.

## Limits

- Baking samples the evaluated pose per frame: a 240-frame clip is 240 keys per bone per channel. Decimate after baking when the engine allows it.
- Retargeting quality depends on matching rest poses and a complete bone map. Fingers and props need an explicit map; there is no automatic guess worth trusting.
- The Cycles modifier on an F-curve previews a loop but never exports. Bake it.
- Do not animate bone scale unless the engine supports it: Roblox and many mobile pipelines do not.
