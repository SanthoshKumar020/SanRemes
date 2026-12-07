---
name: blender-facial-shapekeys
description: "Build a facial rig in Blender with ARKit 52 blendshapes and visemes for lip-sync: sculpt the expressions, mirror and split them left and right, drive them from a control rig, and export them to Unity, Unreal or the web."
---

# Facial Rig & Shape Keys

Faces move in two ways: bones for the jaw, eyes, lids, brows and lips, and blendshapes (shape keys) for everything soft. Most production heads are a hybrid — jaw, eye and tongue bones plus blendshapes for the rest. The interchange set for blendshapes is ARKit 52: the same 52 named shapes that iPhone face tracking, Live Link Face, Unity, Unreal and VRM all understand. Visemes are the 15 mouth shapes for lip-sync.

## When to use this skill

- A head needs expressions, a face rig, or lip-sync for dialogue.
- A character needs ARKit blendshapes for a game, a VTuber setup, or a web avatar.
- Corrective shapes are needed: a joint that collapses, or two expressions that break when combined.

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. The head mesh needs clean edge loops around the eyes and mouth, and the eyes, teeth and tongue must be separate objects parented or weighted to bones, not part of the face mesh. The body rig is `blender-character-rigging`. Retopology for the face loops is `blender-retopology-uv`.

## 1. Choose the approach

| Approach | Use | Notes |
|---|---|---|
| Blendshapes (ARKit 52) | games, VTubers, mocap, web/VRM | the industry interchange set; every shape is sculpted |
| Bones (jaw, eyes, lids, brows, lips) | stylised, low memory, mobile | jaw and eyes as bones are almost always right |
| Hybrid | most production game heads | jaw/eye/tongue bones plus blendshapes for everything soft |
| Rigify face (the `human` metarig) | film-style keyframe animation inside Blender | 100+ face bones, too heavy for engines |

## 2. Create the keys

Create empty, correctly named keys first, then sculpt each one. Names are case-sensitive and engines map by name: `eyeBlinkLeft`, not `EyeBlink_L`. The ARKit set includes `eyeBlinkLeft`, `eyeBlinkRight`, `jawOpen`, `mouthSmileLeft`, `mouthSmileRight`, `browDownLeft`, `browInnerUp`, `cheekPuff`, `tongueOut` and the rest of the 52; the viseme set is the 15 Oculus visemes (`viseme_aa`, `viseme_E`, `viseme_I`, `viseme_O`, `viseme_U` and so on). Create them from the Basis so every key starts at zero deformation.

```python
import bpy
head = bpy.data.objects["Head"]
bpy.context.view_layer.objects.active = head
if not head.data.shape_keys:
    head.shape_key_add(name="Basis")
arkit = ["eyeBlinkLeft", "eyeBlinkRight", "eyeLookDownLeft", "eyeLookDownRight",
         "eyeLookInLeft", "eyeLookInRight", "eyeLookOutLeft", "eyeLookOutRight",
         "eyeLookUpLeft", "eyeLookUpRight", "eyeSquintLeft", "eyeSquintRight",
         "eyeWideLeft", "eyeWideRight", "jawForward", "jawLeft", "jawRight",
         "jawOpen", "mouthClose", "mouthFunnel", "mouthPucker", "mouthSmileLeft",
         "mouthSmileRight", "mouthFrownLeft", "mouthFrownRight", "mouthDimpleLeft",
         "mouthDimpleRight", "mouthStretchLeft", "mouthStretchRight",
         "mouthRollLower", "mouthRollUpper", "mouthShrugLower", "mouthShrugUpper",
         "mouthPressLeft", "mouthPressRight", "mouthLowerDownLeft",
         "mouthLowerDownRight", "mouthUpperUpLeft", "mouthUpperUpRight",
         "browDownLeft", "browDownRight", "browInnerUp", "browOuterUpLeft",
         "browOuterUpRight", "cheekPuff", "cheekSquintLeft", "cheekSquintRight",
         "noseSneerLeft", "noseSneerRight", "tongueOut"]
for name in arkit:
    key = head.shape_key_add(name=name)
    key.value = 0.0
```

Sculpt each key with the key active in Sculpt Mode (`use_shape_key_edit_mode` on), one expression at a time. A shape is done only when every key moves something and no key is left at its empty default: list the keys and check the maximum vertex offset of each before calling the face finished. Symmetric expressions can be sculpted once, then split into Left and Right with a soft blend across X=0; a left-side key can be mirrored to the right on a mesh symmetric on X. Keep eyelids sliding over the eye surface, never through it, and keep head and neck movement out of the face keys — bones do that.

```python
import bpy
from mathutils import Vector
head = bpy.data.objects["Head"]
basis = head.data.shape_keys.key_blocks["Basis"]
for kb in head.data.shape_keys.key_blocks:
    if kb.name == "Basis":
        continue
    moved = max((Vector(kb.data[i].co) - Vector(basis.data[i].co)).length
                for i in range(len(kb.data)))
    print(kb.name, round(moved, 5))
```

## 3. Drive the keys

Keys driven by hand are sliders; keys driven by a control rig are animatable. Add a controller object with one 0–1 custom property per key, and drive each key's value from its property. The driver variable reads the key block through the shape-key data block (`ob.data.shape_keys`), not the mesh. For a corrective driven by a bone pose — an elbow or shoulder fix sculpted in the posed state — drive the key from the bone's local rotation with a `TRANSFORMS` variable, mapped from 0 at rest to 1 at full bend. For a combination shape that fixes two keys used together (`jawOpen` plus `mouthSmile`), drive it with a scripted expression multiplying the two key values. Simple expressions like that do not need Python auto-run.

```python
import bpy
head = bpy.data.objects["Head"]
ctrl = bpy.data.objects["FaceCtrl"]
keys = head.data.shape_keys
jaw = keys.key_blocks["jawOpen"]
fc = jaw.driver_add("value")
drv = fc.driver
drv.type = 'SCRIPTED'
var = drv.variables.new()
var.name = "jaw"
var.type = 'SINGLE_PROP'
var.targets[0].id_type = 'OBJECT'
var.targets[0].id = ctrl
var.targets[0].data_path = '["jawOpen"]'
drv.expression = "jaw"
```

## 4. Export

Relative keys are the only kind that exports; they are the default, so do not switch a key to absolute. Range is 0–1; the slider maximum can be raised for exaggeration inside Blender, but engines clamp to 0–1. Drop unused keys before export: every key costs memory per vertex.

- **Unity:** FBX blendshapes. In the Model importer, set Blend Shape Normals to Calculate (or Import if smoothing was exported). ARKit names map to the AR Foundation face-tracking samples.
- **Unreal:** morph targets ("Import Morph Targets"). Live Link Face uses ARKit names.
- **Roblox dynamic heads:** FACS-based poses with Roblox-specific names, authored as animation frames on a head rig from the official Blender template; ARKit sculpts can be reused by renaming or mapping. Head at most 4,000 tris.
- **VRM / web (three-vrm and similar):** ARKit 52 plus visemes as glTF morph targets. Keep morph-normal export on only if the shading needs it; it roughly doubles the size.

## Shape key rules

- Shapes are deltas from the Basis. Never change the Basis topology after creating keys: adding or removing verts destroys every key.
- One action per key. No head or neck movement inside face keys.
- Applying modifiers on a mesh with shape keys fails. Apply deform modifiers before creating keys, or use `modifier_apply_as_shapekey` for them.
- Keys on meshes with Subdivision: sculpt at level 0, and keep the subdivision modifier after the shape keys.
- `shape_key_add(from_mix=True)` bakes the current mix into the new key: useful for combination shapes, dangerous by accident. The default `from_mix=False` copies the Basis.

## Check it worked

- Every ARKit key moves when its slider goes to 1, and the report shows no unsculpted key.
- Left and Right pairs mirror: `eyeBlinkLeft` at 1 looks like `eyeBlinkRight` at 1, flipped.
- Extreme combinations (`jawOpen` plus `mouthSmile`, `eyeBlink` plus `eyeSquint`) hold up with no interpenetration; where they do not, a corrective combination key exists and is driven.
- The exported file carries the keys with their exact names, and the engine shows them.

## Limits

- Sculpting expressions is hand work: one expression at a time, checked against the reference. There is no automatic expression generator in this skill.
- The Rigify face rig is for film-style work inside Blender; it does not export to engines.
- Lip-sync needs the viseme set plus timed audio; this skill builds the shapes, it does not do the timing. Dialogue timing belongs to the video work, not the face.
