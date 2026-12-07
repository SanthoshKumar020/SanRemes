---
name: blender-geometry-nodes
description: "Build procedural work in Blender with Geometry Nodes: scatter, instancing, fields and attributes, simulation and repeat zones, and a JSON-to-node-tree builder so a scatter or procedural asset is repeatable instead of hand-built."
---

# Geometry Nodes

Geometry Nodes build geometry with a node tree instead of by hand: scatter objects across a surface, instance a mesh thousands of times, deform procedurally, or grow things over time in a simulation zone. The tree stays live and parametric — change a seed or a density and the result updates — which is the point: never bake a procedural setup into static geometry until an export demands it.

## When to use this skill

- Objects must be scattered: grass, rocks, trees, debris, crowd members, products on a shelf.
- A procedural asset is needed: a fence along a curve, a building from a footprint, terrain from noise.
- A setup must repeat with different inputs: same scatter, different seed, density, or scale range.
- Weather precipitation needs its node tree (`blender-weather-fx` builds on this skill).

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. Node types and socket names change between Blender versions: describe every node type with `describe_node_type` before wiring it, and check the installed version with `bpy.app.version` before using a version-specific call. Blender 5.2 changed how modifier inputs are set from Python; on 5.2 and later use the modifier's `properties.inputs`, on older 5.x use the `Socket_N` keys — look the call up with `bpy_api_lookup` on the installed version instead of guessing.

## 1. Core concepts

- **Geometry** flows left to right through sockets with circle shapes. **Fields** (diamond sockets) are functions evaluated per element, on the node that consumes them, in that node's domain.
- **Domains:** Point, Edge, Face, Face Corner, Spline, Instance, Layer. `Capture Attribute` freezes a field at a point in the graph (before topology changes); `Evaluate on Domain` converts between domains.
- **Attributes:** built-ins (`position`, `normal`, `sharp_face`, `material_index`, `UVMap`) plus named ones via `Store Named Attribute`. Named attributes persist after the modifier: that is how node data reaches shaders (the Attribute node) and exporters (glTF exports names starting with `_`).
- **Instances** are cheap: one mesh, many transforms. `Realize Instances` only when the geometry must be edited per instance or exported as a single mesh. Realize as late as possible.
- Inputs exposed on the group interface become **modifier inputs**. Expose only meaningful ones (density, seed, scale range, materials), with minima and maxima set.

## 2. Build a scatter tree

Sketch the data flow first: source geometry, then selection and masks (fields), then generate or instance, then transform and randomise, then realise or merge, then set materials and shading, then output. The snippet builds a ground scatter: points distributed on faces, instanced with a rock, randomised in scale and rotation, with density and seed exposed as modifier inputs.

```python
import bpy
ground = bpy.data.objects["Ground"]
rock = bpy.data.objects["Rock"]
mod = ground.modifiers.new(name="Scatter", type='NODES')
tree = bpy.data.node_groups.new(name="GN_Scatter", type='GeometryNodeTree')
mod.node_group = tree
# Expose Density and Seed on the group interface first, so they become
# modifier inputs; link them to the distribute node below.
tree.interface.new_socket(name="Density", in_out='INPUT', socket_type='NodeSocketFloat')
tree.interface.new_socket(name="Seed", in_out='INPUT', socket_type='NodeSocketInt')
group_in = tree.nodes.new("NodeGroupInput")
group_out = tree.nodes.new("NodeGroupOutput")
distribute = tree.nodes.new("GeometryNodeDistributePointsOnFaces")
instance = tree.nodes.new("GeometryNodeInstanceOnPoints")
obj_info = tree.nodes.new("GeometryNodeObjectInfo")
obj_info.inputs["Object"].default_value = rock
scale_instances = tree.nodes.new("GeometryNodeScaleInstances")
random_scale = tree.nodes.new("FunctionNodeRandomValue")
random_scale.data_type = 'FLOAT_VECTOR'
random_scale.inputs["Min"].default_value = (0.8, 0.8, 0.8)
random_scale.inputs["Max"].default_value = (1.2, 1.2, 1.2)
tree.links.new(group_in.outputs["Geometry"], distribute.inputs["Geometry"])
tree.links.new(group_in.outputs["Density"], distribute.inputs["Density"])
tree.links.new(group_in.outputs["Seed"], distribute.inputs["Seed"])
tree.links.new(distribute.outputs["Points"], instance.inputs["Points"])
tree.links.new(obj_info.outputs["Geometry"], instance.inputs["Instance"])
tree.links.new(instance.outputs["Instances"], scale_instances.inputs["Instances"])
tree.links.new(random_scale.outputs["Value"], scale_instances.inputs["Scale"])
tree.links.new(scale_instances.outputs["Instances"], group_out.inputs["Geometry"])
# Set the exposed inputs on the modifier after building. On Blender
# 5.2+ use: getattr(mod.properties.inputs, identifier).value
# Look the identifier up from the interface socket; on older 5.x the
# same inputs are set with mod["Socket_N"] keys.
```

Randomness rule: always expose a Seed, and use Random Value with the ID or Index field so results stay stable when counts change. Scale-independent setups use Object Info (Relative) and real units; apply the object scale or read it explicitly. Materials go on with Set Material inside the tree; the material must exist in the file, and instances keep their own materials. Node output loses auto-smooth unless the tree adds Set Shade Smooth; UVs from primitives come out as `UVMap` and must be stored with Store Named Attribute (Face Corner, 2D Vector, name `UVMap`) or they are dropped.

## 3. Zones and advanced types

| Feature | Nodes | Use |
|---|---|---|
| Simulation zone | Simulation Input / Output (paired) | per-frame state: growth, particles, erosion; bake to keep |
| Repeat zone | Repeat Input / Output | iterate N times: L-systems, relaxation, recursive subdivision |
| For Each Element | For Each Geometry Element Input / Output | run a sub-graph per element: per building lot, per island |
| Closures and bundles (5.0+) | Closure Input / Output, Combine / Separate Bundle, Evaluate Closure | pass functions and structured data around; reusable strategy groups |
| Lists (5.2) | Field to List, List Get Item, List Length, Sort List, Filter List | real arrays, not fields |
| Grids and SDF (4.x–5.x) | Mesh to SDF Grid, SDF Grid Boolean, SDF Grid Fillet, SDF Grid Offset, Grid to Mesh | smooth booleans, remeshing, fillets, voxel effects |
| Physics (5.2, experimental) | XPBD solver plus bundles | node-based cloth and hair; see `blender-simulation` |
| Gizmos | Gizmo Linear / Dial / Transform | viewport handles for inputs |

Zones need their input paired with their output, plus items on the output node (repeat items, state items). Simulation zones need baking for playback and export (`object.geometry_node_bake_single`, or the modifier's bakes). Node tools (`is_tool = True` on the group, with an edit mode set) turn a group into an operator in the 3D View menus, for editing workflows.

## 4. Ship it

Either keep it procedural (in the .blend file or an asset library), or apply the modifier for exporters. Check `blender-asset-qa` if the result will be exported as realised geometry, and `game-model-pipeline` for instance counts and tri budgets. Performance rules: avoid realising millions of instances, prefer Points plus instances for scatter, use Merge by Distance sparingly.

## Check it worked

- The evaluated counts (verts, faces, instances) match the intent, and the node tree reports no warnings.
- Changing the Seed changes the layout; changing the Density changes the count; nothing else moves.
- A viewport screenshot shows the scatter where it belongs: on the ground, not floating, not under it.
- The realised export, where one is needed, matches the procedural result.

## Limits

- Socket names and modifier-input APIs change between Blender versions. This skill describes node types before wiring them for exactly that reason; a tree written blind against the wrong version fails at the first link.
- Simulation zones must be baked before playback or export; an unbaked zone re-simulates on every frame change and drifts.
- Node-based physics is experimental in 5.2. Classic cloth is the production-proven route (`blender-simulation`).
- Exporters see the evaluated mesh. Instances become glTF instancing or are realised on export, depending on the exporter.
