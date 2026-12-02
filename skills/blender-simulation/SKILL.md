---
name: blender-simulation
description: "Run physics in Blender: rigid-body destruction, classic cloth for flags and drapes, Mantaflow liquids, smoke and fire, and bake every simulation to keyframes or a point cache before rendering or export."
---

# Simulation

Simulations are frame-rate and scale dependent: set the frame rate and the real-world scale before tuning anything, or the same settings behave differently on the next run. Always bake before rendering or exporting, and never rely on viewport playback order. Choose the solver by the job, not by habit.

## When to use this skill

- Objects must fall, stack, or break apart; a flag must wave; a garment must drape; a liquid, smoke, or fire effect is needed.
- A simulation looks right in the viewport but wrong in the render, or the export carries no motion.
- Hair must move (`blender-hair-grooming` builds the groom; this skill moves it).

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. Set `scene.render.fps` and the scale first; the toolkit's scene-hygiene snippet does both. Simulations are the heaviest work in this pack on a CPU-only laptop: test at low resolution and low quality first, and raise them only for the final pass.

## 1. Choose the solver

| Need | Use |
|---|---|
| Falling, stacking, destruction | Rigid Body (Bullet). Pre-fracture with a fracture tool or Geometry Nodes Voronoi |
| Clothing, flags, drapes (production-proven) | Classic Cloth modifier plus Collision modifiers |
| Node-based cloth or hair, custom forces, procedural setups | Cloth Dynamics / Hair Dynamics node assets (Blender 5.2+, experimental) |
| Liquids, smoke, fire | Mantaflow fluid domain plus flow and effector objects |
| Hair grooms | Curves objects plus hair node assets (`blender-hair-grooming`) |
| Growth, trails, custom per-frame logic | Geometry Nodes simulation zone (`blender-geometry-nodes`) |
| Soft jiggle for games | Bones with spring or jiggle in the engine, or constraints baked to keys |

## 2. Rigid bodies

Real scale and real mass matter: mass is volume times density (wood 500–700, concrete 2,400, steel 7,850, plastic 950 kg/m³). Collision shape is `CONVEX_HULL` for dynamic objects (fast, stable) and `MESH` only for passive concave colliders; use `BOX`, `SPHERE` or `CAPSULE` when they fit. Stability comes from substeps and iterations (10 and 10) and a small collision margin (1 mm). Never start objects interpenetrated.

```python
import bpy
crate = bpy.data.objects["Crate1"]
floor = bpy.data.objects["Floor"]
bpy.context.view_layer.objects.active = crate
bpy.ops.rigidbody.objects_add(type='ACTIVE')
crate.rigid_body.mass = 12.5
crate.rigid_body.collision_shape = 'CONVEX_HULL'
crate.rigid_body.collision_margin = 0.001
bpy.context.view_layer.objects.active = floor
bpy.ops.rigidbody.objects_add(type='PASSIVE')
floor.rigid_body.collision_shape = 'MESH'
world = bpy.context.scene.rigidbody_world
world.substeps_per_frame = 10
world.solver_iterations = 10
world.point_cache.frame_start = 1
world.point_cache.frame_end = 120
```

Export needs keyframes, not a live simulation: sample each object's world matrix per frame and key it. That is the robust route — it works in the live session and in exports, where the rigid-body world does not travel.

```python
import bpy
scene = bpy.context.scene
obj = bpy.data.objects["Crate1"]
obj.rotation_mode = 'QUATERNION'
for frame in range(scene.frame_start, scene.frame_end + 1):
    scene.frame_set(frame)
    obj.keyframe_insert(data_path="location", frame=frame)
    obj.keyframe_insert(data_path="rotation_quaternion", frame=frame)
```

## 3. Classic cloth

The mesh needs even quad density (2–5 cm edges for clothing): a subdivided plane or a retopologised garment, never ngons. Pinning is a vertex group with weight 1 (`vertex_group_mass`); animate pinned verts with hooks or the armature. Colliders get a Collision modifier (thickness 1–5 mm), plus self-collision for folds. Raise quality (steps) for fast motion. Apply cloth as a shape key for a static drape, or bake to an Alembic or point cache for render. For games, bake to bones or apply the static drape.

```python
import bpy
flag = bpy.data.objects["Flag"]
cloth = flag.modifiers.new(name="Cloth", type='CLOTH')
cloth.settings.mass = 0.15
cloth.settings.tension_stiffness = 15
cloth.settings.bending_stiffness = 0.5
cloth.settings.quality = 8
cloth.settings.vertex_group_mass = "Pin"
pole = bpy.data.objects["Pole"]
col = pole.modifiers.new(name="Collision", type='COLLISION')
col.settings.thickness_outer = 0.003
scene = bpy.context.scene
scene.frame_set(scene.frame_start)
for frame in range(scene.frame_start, scene.frame_end + 1):
    scene.frame_set(frame)
print("cloth baked through frame", scene.frame_end)
```

Stepping through every frame in order fills the point cache; that is the bake. Changing anything — frame range, settings — invalidates caches, so re-bake after any change.

## 4. Node-based dynamics (Blender 5.2+, experimental)

The Cloth Dynamics and Hair Dynamics assets are geometry-node assets shipped with Blender 5.2 and later. Append them from the bundled dynamics assets file, add the Cloth Dynamics modifier to the cloth object and a Collider modifier to each collider, and feed the collider objects into the modifier's effectors collection. Inputs include Pin Group, Stretchiness, Bendiness, Substeps (5), Constraint Steps (15), Mass, Friction, Collision Radius, Linear Damping and Gravity, plus Tearing with a mode and threshold. The interfaces may change between versions, so pin the Blender version in production and look the asset inputs up with `describe_node_type` before wiring them. Limits in 5.2: no self-collision yet, no built-in wind or turbulence (build a custom force for those).

## 5. Fluids (Mantaflow)

A domain object, flow objects, and effector obstacles. Resolution 64 for a preview, 128–256 for a final; set the cache directory and use cache type ALL so the bake survives. Bake with `bpy.ops.fluid.bake_all()` with the domain active. This is slow on this CPU: test at low resolution first, and expect a final bake to take a long time.

```python
import bpy
domain = bpy.data.objects["FluidDomain"]
bpy.context.view_layer.objects.active = domain
mod = domain.modifiers.new(name="Fluid", type='FLUID')
mod.fluid_type = 'DOMAIN'
mod.domain_settings.domain_type = 'LIQUID'
mod.domain_settings.resolution_max = 64
mod.domain_settings.cache_directory = "//cache_fluid"
mod.domain_settings.cache_type = 'ALL'
flow = bpy.data.objects["WaterInflow"]
fmod = flow.modifiers.new(name="Fluid", type='FLUID')
fmod.fluid_type = 'FLOW'
fmod.flow_settings.flow_type = 'LIQUID'
fmod.flow_settings.flow_behavior = 'INFLOW'
bpy.ops.fluid.bake_all()
```

## Check it worked

- Rigid bodies come to rest on the collider: the lowest point of each object ends at the collider top, with no tunnelling and no interpenetration at the start.
- Cloth settles without exploding at frame 1 (explosions mean starting interpenetration or a zero-area face) and without passing through the collider.
- The bake survives a reload: scrubbing the timeline after reopening the file shows the same motion, because the cache or the keyframes are stored, not recomputed live.
- The export carries the motion: keyframed objects move in the target engine or viewer.

## Limits

- The node-based dynamics assets are experimental in 5.2: no self-collision, no built-in wind, interfaces that may change. Classic cloth is the production-proven route.
- Fluids are the slowest simulation in the pack on this CPU. A high-resolution liquid bake can take hours; keep the domain small and the resolution low unless the shot demands otherwise.
- Simulations never export live: bake to keyframes, a point cache, or Alembic first, or the export is a still frame.
- Hair Dynamics simulates on playback. For stills on frame 1 it is a pass-through; bake it before animated renders.
