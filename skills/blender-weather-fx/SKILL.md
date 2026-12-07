---
name: blender-weather-fx
description: "Add weather to a Blender scene: looping Geometry Nodes rain, snow, dust and embers, wet surfaces and puddles with ripples, snow cover, and storm lightning with multi-stroke flashes."
---

# Weather FX

Weather is layers, and any one layer alone looks fake: atmosphere and fog, rain or snow streaks in the middle distance, splashes and ripples on the ground, wet reflections. Rain and puddles at night are what sell a wet scene, because wet surfaces reflect every practical light. Build the mood first — sky, sun or moon, fog — then add the weather on top of it. Real scale is mandatory: speeds, densities and puddle sizes are in metres.

## When to use this skill

- A scene needs rain, snow, dust, ash or embers.
- A street must read as wet after rain, with puddles and ripples.
- A storm needs lightning, or terrain and roofs need snow cover.

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. Light the scene first (`blender-polyhaven-hdri` for the sky and key light, `blender-product-polish` for practicals): rain is visible only when backlit or side-lit against a darker background, and front-lit rain disappears. Building the precipitation needs `blender-geometry-nodes`; the wet-surface work is shader nodes on the existing materials.

## 1. Precipitation: rain, snow, dust, ash, embers

Build the precipitation as a Geometry Nodes modifier on an `ENV_Weather_<Type>` object. Its box covers what the camera sees across the frame range and is fixed in world space, so a moving camera does not drag the rain along. With no camera, cover an 18 m box. The floor is the lowest top of the ground objects, and a raycast against those objects stops particles at the first hit — roofs, awnings, streets — so rain does not fall through the set. The loop is seamless with no simulation: each particle lives a whole number of times per loop, so the last frame plus one equals the first frame exactly, and any frame renders on its own.

Real speeds: rain 7 m/s (9 at heavy or storm), snow 1, ash 0.6, dust 0.15, embers rise at 1.5, plus wind in m/s. Rain is a three-sided streak, not motion blur: streak length is speed times half a frame (a 180° shutter), aligned to the travel direction, and motion blur stays off because it costs render time for the same look. Rain spawns splash crowns lasting 80 ms at each ground hit, aligned to the surface normal. Particles closer than 1.5 m to the camera are hidden, because huge blobs ruin shots. Density per intensity in particles per cubic metre: rain 5 / 15 / 40 / 80, snow 10 / 30 / 80 / 160. Keep the viewport fraction at 10% and the render at 100%; the viewport never shows the real density.

```python
import bpy
# A cube named ENV_Weather_Rain, scaled to cover the camera frustum
# across the frame range, is the volume the rain lives in.
bpy.ops.mesh.primitive_cube_add(size=18)
rain = bpy.context.active_object
rain.name = "ENV_Weather_Rain"
# The streak itself: a thin stretched cube, 2 mm across and 35 cm long
# (length is speed x half a frame at 7 m/s and 24 fps).
bpy.ops.mesh.primitive_cube_add(size=1)
streak = bpy.context.active_object
streak.name = "ENV_RainStreak"
streak.scale = (0.002, 0.002, 0.35)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
mod = rain.modifiers.new(name="Rain", type='NODES')
tree = bpy.data.node_groups.new(name="GN_Rain", type='GeometryNodeTree')
mod.node_group = tree
group_in = tree.nodes.new("NodeGroupInput")
group_out = tree.nodes.new("NodeGroupOutput")
distribute = tree.nodes.new("GeometryNodeDistributePointsInVolume")
instance = tree.nodes.new("GeometryNodeInstanceOnPoints")
obj_info = tree.nodes.new("GeometryNodeObjectInfo")
obj_info.inputs["Object"].default_value = streak
tree.links.new(group_in.outputs["Geometry"], distribute.inputs["Geometry"])
tree.links.new(distribute.outputs["Points"], instance.inputs["Points"])
tree.links.new(obj_info.outputs["Geometry"], instance.inputs["Instance"])
tree.links.new(instance.outputs["Instances"], group_out.inputs["Geometry"])
# Expose Count and Speed as group inputs so they stay tunable without
# rebuilding the tree; set them on the modifier after building.
tree.interface.new_socket(name="Count", in_out='INPUT', socket_type='NodeSocketInt')
tree.interface.new_socket(name="Speed", in_out='INPUT', socket_type='NodeSocketFloat')
```

The exact node wiring for the fall offset, the ground raycast, and the splash crowns depends on the installed Blender version, so describe each node type first and verify the evaluated instance count after building. Check the result with a render at the final resolution — rain density and streak visibility do not show in the viewport.

## 2. Wet surfaces, puddles, ripples, streaks

Wetness is a shader change, not a new material: put one `ENV_Weather` node group in front of each Principled BSDF, and record the originals on the material so the change can be removed exactly. Wet porous surfaces darken (up to 55% by porosity), lose roughness, and gain a water film as a coat layer. Use porosity 0.6–0.9 for asphalt, concrete, wood and fabric, and 0.1–0.2 for metal, glass and plastic. Puddles are domain-warped world-space noise on up-facing faces: inside a puddle the coat is full, the coat roughness is 0.02 (a mirror), and the base normal flattens, because water fills the cracks. Ripples are expanding rings, one per roughly 17 cm cell, driven by a frame driver — a simple expression, so it works without auto-run scripts — and they only show inside puddles. Wall streaks are vertical noise that adds coat runs. Changing a shared material wets every object that uses it, so duplicate materials first to limit the effect to the intended objects.

```python
import bpy
street = bpy.data.objects["Street"]
mat = street.data.materials[0]
mat.use_nodes = True
tree = mat.node_tree
bsdf = tree.nodes["Principled BSDF"]
# Wet look on the existing material: darken the base colour, drop the
# roughness, and add a water film as a coat. Values are the Lagarde
# wet-surface model: porous albedo darkens up to 55% x porosity.
base = bsdf.inputs["Base Color"].default_value
porosity = 0.8
bsdf.inputs["Base Color"].default_value = (base[0] * (1 - 0.55 * porosity),
                                           base[1] * (1 - 0.55 * porosity),
                                           base[2] * (1 - 0.55 * porosity), 1.0)
bsdf.inputs["Roughness"].default_value = 0.15
bsdf.inputs["Coat weight"].default_value = 1.0
bsdf.inputs["Coat roughness"].default_value = 0.02
```

## 3. Snow cover

Snow is up-facing coverage with a noisy edge: albedo 0.9, roughness 0.6, a fine bump. For real thickness, add a snow-cover Geometry Nodes modifier that subdivides up-facing faces and extrudes them upward by a noise height that is never zero, so there is no z-fighting; the snow uses its own material with subsurface scattering. Run `blender-asset-qa` on the snow geometry if the asset will be exported.

## 4. Lightning

A strike is three return strokes about 50 ms apart — at least two frames apart, so the flicker reads at 24 fps — each a peak followed by a two-frame decay. The flash is a cool sun light, keyed against the scene's key light at about 2.5 times its strength, and the bolt is a branching emissive curve, keyed with the flash, placed far away, in frame and off-centre. The world background strength flashes with it. Keys use linear interpolation: flashes must snap, not ease.

```python
import bpy
scene = bpy.context.scene
sun = bpy.data.objects["StormFlash"]
sun.data.energy = 2.5 * bpy.data.objects["KeyLight"].data.energy
sun.keyframe_insert(data_path="data.energy", frame=100)
sun.data.energy = 0.0
sun.keyframe_insert(data_path="data.energy", frame=98)
sun.keyframe_insert(data_path="data.energy", frame=104)
for fc in sun.animation_data.action.layers[0].strips[0].channelbag.fcurves:
    for kp in fc.keyframe_points:
        kp.interpolation = 'LINEAR'
```

## Check it worked

- A render at the final resolution shows the rain or snow at full density, backlit or side-lit, with splashes where it hits the ground and no streaks floating in front of the lens.
- Wet surfaces reflect the practical lights; puddles are mirrors with ripples, and the dry parts of the same material still read dry.
- The lightning flash snaps on and off in two frames, with no eased ramp.
- Removing the weather restores the original materials exactly.

## Limits

- Weather built in Blender is for renders. For games, export the masks instead — a vertex-colour attribute or baked wet textures plus the snow-cover meshes — and build the live weather in the engine's own system.
- Puddle reflections need raytracing in Eevee for the full look, which is slow or unavailable on this CPU-only laptop; Cycles gives better reflections at a much higher render cost. Judge the trade per shot.
- Precipitation counts are capped for memory: if the scene caps the count, widen the box or lower the density rather than raising the cap.
- Fog and atmosphere belong to the mood pass before this skill; weather alone does not make a night scene.
