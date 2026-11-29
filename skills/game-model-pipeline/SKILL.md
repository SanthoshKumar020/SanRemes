---
name: game-model-pipeline
description: "Create, convert, validate or animate 3D assets with Blender scripting and generation services: clarify the target, script the repeatable work, validate against budgets, and log the result."
---

# 3D Model and Animation Pipeline

Consistent, engine-ready 3D content, with the bot doing scripting and
automation and a human making the judgment calls. Be upfront about what
the bot can deliver versus what needs a human artist — do not promise AAA
fidelity.

Source: adapted from claude-code-game-kit (https://github.com/Er2oneousbit/claude-code-game-kit), MIT license. Its 3D pipeline stages (style bible, source, script, validate,
export, import, log) are followed here; the kit's own generation tools and
paid services are not reproduced — generation is described generically and
any paid step needs the person's explicit yes to a quoted cost first.

## When to use this skill

- The person wants 3D models, props, environment kits, characters, rigs,
  animations, retargeting, LODs, or asks how to make assets look better.

## The workflow

1. **Clarify the target.** Asset class, style references, poly and texture
   budget, rig type, engine import path. Read the art direction section of
   the design doc. If a style bible is missing, propose one first.
2. **Be upfront** about what the bot can deliver for this request (script,
   procedural result, pipeline glue) versus what needs a human pass (hero
   sculpt, retopology, animation polish).
3. **Check tools.** Is Blender available, is a Blender MCP available, are
   generation service keys configured (never read or print keys). Say what
   is missing. A character from a concept or an idea goes through
   model-ready reference views first (A-pose, arms out, flat light, plain
   grey: front, left, back, right) — show them to the person and get a yes
   before any 3D run. Local generation on the person's own GPU is free;
   any paid generation route needs a quote shown and a yes every time.
4. **Prefer scripts.** Write a Blender Python script with arguments, error
   handling and idempotent behaviour. Run headless. Fix the script, never
   the exported mesh. Prompts for generation services come from
   `game-gen-brief`.
5. **Validate** against the asset's class budget (prop, kit, hero, NPC) or
   the budgets the architecture doc overrides. Without a class, a loose
   preset lets over-budget assets pass. Report numbers, not vibes.
6. **Export** glTF 2.0 (`.glb`) by default, FBX only if the engine needs
   it. One export preset, never ad hoc: rotation and scale applied, pivot
   at the bottom centre, names cleaned, LODs written, validation run on
   the result.
7. **2D game, 3D source.** Render sprite sheets from the model (directions
   and action as arguments), then follow the 2D pipeline in
   `game-asset-intake`.
8. **Engine check.** Import into a test level, verify scale, materials,
   collision, LODs. Ask the person to confirm the look.
9. **Log it** with `game-asset-intake`, marking AI-assisted or
   third-party content, and keep the generating script in the repo.
10. **Animation.** Retarget or author per the notes below. Clips from an
    animation pack onto a rig with matching bone names. Script loop
    cleanup, root motion, foot-slide checks. Gameplay timings come from
    data first.

## Honest division of labour

The bot is good at: Blender scripts (procedural props, modular kits,
geometry nodes, shaders); batch work (rename, bake, LODs, collision
meshes, export presets, texture downsizing); pipeline glue; retarget and
cleanup scripts, loops, root motion, import settings; validation (poly
budgets, scale, pivots, naming, UV checks). The person still owns: art
direction, silhouette, readability, "does it look good"; sculpting and
hero-asset polish; retopology and cleanup of generated meshes; animation
timing, weight, and game feel; final lighting and material look. Expect
the usual split: static scenery looks great, the interactive parts
(animation, collision, held items) break. Solo target: a **cohesive
stylized look** from kitbashing plus procedural variation. Simple stylized
shapes plus good lighting beat a failed "realistic" mesh.

## Pipeline stages in detail

1. **Style bible** in the concepts doc and the design doc's art section:
   poly budget per class, texel density, palette, references, scale (1
   unit = 1 m), axes.
2. **Source the base.** CC0 kits first. Generated meshes are drafts: log
   them as AI-assisted in the asset log with the generator plan or tier,
   since commercial rights can depend on it.
3. **Build or modify by script**, headless, idempotent, printing what it
   did.
4. **Validate** loudly — fail on over-budget, never silently pass.
5. **Export** with one preset; keep a downloaded pack's folder layout for
   the source, and refuse a source whose texture files are missing,
   because the export would drop the texture without a word.
6. **Import** with the engine settings in the project's engine notes.
7. **Log and credit** every asset.

## Animation notes

- Script loop cleanup, root motion and foot-slide checks; gameplay timings
  come from data first.
- Creatures and non-humanoids are experimental: expect a human pass.
- A scarf, cape, hair or tail that moves stiffly with the torso gets a bone
  chain and secondary motion.
- An asset's UVs deserve their own acceptance check: AI unwrapping is
  unreliable, so check the unwrap rather than trusting it.
- Vegetation: bake groups of leaves into colour and normal textures on
  flat planes while keeping trunk and main branches as real geometry;
  hero trees get cut hard on triangle count before they ship.

## Budgets

Set real budgets in the architecture doc (poly count and texture size per
asset class, texel density). The pipeline's defaults are placeholders
until the person sets theirs.

## Rules

- Label any tool, API, or Blender function claim **verified** or
  **unverified**. Blender's Python API changes between versions, so
  confirm against the installed version.
- Grade sourced claims by how well they are backed — see
  `docs/game-dev/evidence-ledger.md`.
- Never read or print a key. A paid step runs only after the person says
  yes to a quote.
