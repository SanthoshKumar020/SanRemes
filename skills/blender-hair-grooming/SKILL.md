---
name: blender-hair-grooming
description: "Groom hair and fur in Blender with hair curves: guides and interpolated children, clumping and curl, Principled Hair shading, hand combing, and game hair cards with a rendered strand atlas."
---

# Hair Grooming

Hair in Blender is curves: a few hundred to a few thousand guide strands carry the shape, and thousands of interpolated children give the volume. Style the guides, never the children. The stack is layered — length, then clump, then curl and wave, then frizz and noise, then the strand profile — with each layer a separate modifier that can be toggled. Hair physics is `blender-simulation`; look-dev under the final lights is `blender-product-polish` or `blender-polyhaven-hdri`.

## When to use this skill

- A character needs hair, a beard, eyebrows, or fur.
- A groom looks like a helmet, a single tuft, or a flat sheet instead of hair.
- Game hair cards are needed from a strand groom, with a texture atlas.

## Prerequisites

Run `blender-toolkit` first: connect, health-check, and save the .blend file. Run every snippet below through `execute_code` (`{"type": "execute_code", "params": {"code": "..."}}`), as `blender-toolkit` describes. The surface the hair grows from — the scalp, the head, the body — must have UVs first (hair attaches by UV) and a painted vertex group where hair grows; that group becomes the density mask, so soft edges give a natural hairline. Apply the head's scale before grooming: lengths and densities are in world metres, and changing the surface topology after grooming breaks the attachment. Groom last, or groom again.

## 1. Grow the groom

Add empty hair on the surface. That sets up the curves object, parents it to the surface, attaches it by UV, and adds Capture Rest Geometry to the surface. Then stack the bundled hair node assets in order: Generate (guides per square metre, from the density mask), Interpolate (children per square metre), Clump, Curl, Displace plus Shrinkwrap for droop, Noise, and Set Hair Curve Profile for the strand radius with a tapered tip. Keep each asset a live modifier with its own inputs, so the groom can be tuned without rebuilding it.

```python
import bpy
head = bpy.data.objects["Head"]
bpy.context.view_layer.objects.active = head
bpy.ops.object.curves_empty_hair_add()
hair = bpy.context.active_object
hair.name = "Hair"
```

The numbers that matter: a human scalp is about 100–150k hairs at roughly 200 per cm²; a CG groom is 30k–150k rendered strands from 300–3,000 guides. Strand radius is 0.03–0.05 mm in real life; use 0.05 mm, thicker only with fewer strands. Clump and curl guide distances are about 10% of the strand length — the asset default of 0.1 m collapses a whole head into a few tufts. Droop pulls the strands down by a fraction of their length while keeping them about 2 mm above the surface. On this laptop keep the viewport fraction at 0.2 or below on full heads: the final strand counts only appear in renders, and 7.2 GB of RAM does not forgive a full-density viewport.

## 2. Comb by hand

Procedural droop gives a believable base, not a hairstyle. For anything hero, comb in Curves Sculpt mode: Comb, Add, Puff, Pinch, Grow/Shrink, Smooth, Slide, Density, Delete, Pull Tips. Work in layers as well as in space: shape the silhouette first, then the parting and the locks, then the flyaways last. Check the groom from every angle as it is combed; hair that reads from the front and fails from the back is the usual miss.

## 3. Shade the hair

Hair reads mostly from specular and depth — clumps catching highlights — not from albedo. Use the Principled Hair BSDF and set the colour by melanin: black 1.0, dark brown 0.8, brown 0.65, light brown 0.45, blond 0.25, platinum 0.1; red is melanin 0.5 with redness 0.9; grey is melanin 0 with a tint. Roughness 0.25–0.35 reads glossy, 0.5 reads dry; radial roughness 0.3. Judge it under the final lights, not the default studio light.

```python
import bpy
mat = bpy.data.materials.new(name="Hair_Brown")
mat.use_nodes = True
bsdf = mat.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Melanin"].default_value = 0.65
bsdf.inputs["Roughness"].default_value = 0.3
hair = bpy.data.objects["Hair"]
hair.data.materials.append(mat)
```

## 4. Game hair cards

Engines do not render 150k strands. Convert the groom to cards: pick well-spread strands, build a flat ribbon along each one, and render a strand atlas the cards sample. Cards taper to about 30% at the tip, lie flat against the surface, and carry UVs running root 0 to tip 1, one atlas column per card. Layer the cards from the scalp outward: dense, wide, opaque cards on the scalp to hide skin, mid layers, then thin flyaway cards on top. Budgets are roughly 20k–60k tris for a hero, 5k–15k for an NPC. Bend cards into S and C shapes, never flat planes, and check them from every angle. Engines use alpha test or dither with a depth prepass, root-to-tip darkening, and a per-strand variation map. The atlas needs three textures: the colour and coverage map with darker roots and coverage in alpha, a root-tip map, and an ID map; the card material uses dithered alpha with no backface culling.

## 5. Export grooms

Strand hair for Unreal Groom or Houdini exports as Alembic or USD, both writing the evaluated curves. Bake the modifier stack first if the target needs guides only. Hair Dynamics simulates on playback; for stills on frame 1 it is a pass-through, so bake it (`blender-simulation`) before animated renders.

## Check it worked

- Roots sit on the surface: the maximum root gap is near zero, and no strand floats.
- The groom reads as hair from the front, the sides and the back, with clumps catching highlights under the final lights.
- The viewport stays usable: strand counts are modest in the viewport, full only at render time.
- Cards, where used, hide the scalp, bend in S and C shapes, and hold up from every angle inside the tri budget.

## Limits

- The Hair Dynamics node asset needs Blender 5.2 or later; on an older 5.x install, groom without it and bake motion with classic simulation instead. Check `bpy.app.version` before assuming it exists.
- Grooming is hand work at the guide level. This skill sets up the stack and the numbers; the hairstyle itself is combed, not generated.
- Fur is the same stack at shorter lengths (1–5 cm) and higher density with little clump; the same RAM warning applies harder.
- Changing the surface topology after grooming breaks attachment. Groom last, or re-run the setup.
