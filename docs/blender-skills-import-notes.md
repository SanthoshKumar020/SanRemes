# Blender skills import — EL4CTEO/blender-skills

Branch `blender-skills-import`, from master at `dda6cdbb`. Upstream is
[EL4CTEO/blender-skills](https://github.com/EL4CTEO/blender-skills)
(MIT, 28 skills, Blender 5.2+ verified on 5.3, 79 headless Blender
tests). Nothing upstream was copied: every skill below was written
fresh for SanRemes, in SanRemes's skill format, routed through the
MCP for Blender addon (`execute_code` over localhost:9876) instead of
upstream's headless scripts, and checked against the existing
14-skill Blender Studio pack. The upstream repo was cloned to
`~/workspace/el4cteo-blender-skills` for study only; no file from it
is in this repo. (A pre-existing `~/workspace/blender-skills-check`
is a different, older clone — kevinbadi/blender-skills — and was
left untouched.)

## Adapted (12)

| Skill | What it adds over the existing 14 |
|---|---|
| `blender-character-rigging` | Rigify metarig fit and generate, heat-weight skinning with cleanup rules, deformation stress tests, and a clean game skeleton for Unity, Unreal, or Roblox. The old pack had only manual Mixamo bone-name retargeting. |
| `blender-facial-shapekeys` | ARKit 52 blendshapes, visemes, sculpting and mirroring rules, drivers from a control rig, and engine export notes. Nothing in the old pack touched faces. |
| `blender-clothing` | Garments built from the body, weight transfer, body masking, cloth draping, morphs that follow the body, and a poke-through check. New. |
| `blender-hair-grooming` | Hair curves, guides and children, clump and curl, Principled Hair shading by melanin, hand combing, and game hair cards with a strand atlas. New. |
| `blender-simulation` | Rigid body, classic cloth, Mantaflow fluids, node-based dynamics (5.2+, experimental), and baking to keyframes or cache. New. |
| `blender-weather-fx` | Looping Geometry Nodes rain, snow, dust and embers, wet surfaces and puddles with ripples, snow cover, and storm lightning. New. |
| `blender-asset-qa` | The review gate every other skill points at: a numbers check (non-manifold edges, duplicate verts, n-gons, UV and material errors) plus the visual check. New. |
| `blender-video-editing` | Video Sequencer edits (clips, crossfades, titles, music fades) and motion tracking for match-moving. The old pack only encoded finished frames with ffmpeg. |
| `blender-geometry-nodes` | Scatter, instancing, fields and attributes, simulation and repeat zones, and a repeatable node-tree builder. New. |
| `blender-retopology-uv` | Automatic retopology, deformation edge flow, seams and unwrapping, packing, and texel density. The old pack touched UVs only when applying a Poly Haven texture. |
| `blender-animation` | Keyframe workflow, slotted actions and the channelbag API, loop pop and hitch checks, baking a control rig to a game skeleton, root motion, and mocap/BVH retargeting. The old pack had only Mixamo import and NLA strips. |
| `blender-texture-baking` | Cycles high-to-low bakes (normal, AO, curvature, ID, thickness), cage versus extrusion, ORM packing, and procedural-to-texture self-bakes. New. |

## Skipped (16)

| Skill | Why |
|---|---|
| `blender-core` | Duplicate: `blender-toolkit` is already the pack's start-here skill (connect, health-check, execution model, routing). |
| `blender-scene-setup` | Mostly duplicate of `blender-toolkit` §2 (units, naming, frame range, apply transforms). Its new parts — collections, linking, asset libraries — are project organisation the pack does not need at its current scale. Deferred, not rejected. |
| `blender-hardsurface-modeling` | Overlaps `blender-toolkit` §4 (bevel, boolean, mirror, array). Its deeper shading and workflow depth is real, but the pack's prop work is Poly Haven models plus product polish, not from-scratch hard-surface modelling. Deferred. |
| `blender-sculpting` | Brush work does not agent well over MCP, and its procedural ops overlap `blender-retopology-uv` auto-retopo and `game-model-pipeline` cleanup. Deferred. |
| `blender-pbr-materials` | Overlaps `blender-toolkit` §5 and `blender-polyhaven-material`. Its deeper colour-space and ORM rules matter mostly at game export, which `game-model-pipeline` owns. Deferred. |
| `blender-texturing` | New, but a manual art lane (wear, grime, decals, trims, texture painting) with no texture-painting workflow in the pack; product work uses Poly Haven textures. Deferred. |
| `blender-game-optimization` | Duplicate: `game-model-pipeline` owns budgets, validation, and LODs. |
| `blender-export-pipelines` | Duplicate: `blender-threejs-export` owns GLB/web export and `game-model-pipeline` owns the engine export presets. |
| `blender-rendering` | Duplicate of `blender-toolkit` §3 (Eevee setup) plus the `ffmpeg` skill. Cycles is deliberately opt-in on the CPU-only laptop; batch rendering adds nothing the pack needs. |
| `blender-lighting-lookdev` | Duplicate of `blender-product-polish` (three-point studio) plus `blender-polyhaven-hdri` and `blender-polyhaven-studio`. |
| `blender-stylized-npr` | New, but out of scope for the pack's product-video lane; the user's Tamil reels are AI video, not Blender NPR. A later addition if he wants anime-style Blender renders. |
| `blender-environment-kits` | Overlaps `blender-polyhaven-scene` (build a scene from models). Terrain and scatter depth is real but beyond current use. Deferred. |
| `blender-time-of-day` | New, but a lighting extra on top of `blender-polyhaven-hdri`, not a gap that blocks any current workflow. Deferred. |
| `blender-addon-development` | Out of scope: SanRemes ships no Blender addons, and writing Blender extensions is a different product. |
| `blender-pipeline-automation` | Out of scope: headless batch and CI conflicts with the pack's live-MCP route, and there is no Blender on the build machine. |
| `blender-workflow-recipes` | Meta-playbooks; the pack composes through cross-references in `blender-toolkit` and `docs/blender-studio.md` instead. |

## Verification

- `skills/blender-studio-skills.test.ts` extended to all 26 skills
  (manifest, frontmatter, discovery, slash commands, mount phrases,
  MCP-only with no paid generation service, Poly Haven credit) and
  run focused on this VM.
- Every new `SKILL.md` was checked to contain `execute_code` and to
  contain none of the paid-service markers the test forbids.
- No live Blender run was possible here: Blender is not installed
  on this VM. The Python snippets use the stable 5.x data API, and
  calls that need 5.2+ (Hair Dynamics asset, Geometry Nodes modifier
  inputs) or 5.0+ (Sequencer media type, strips API) say so in the
  skill. The user must verify on his laptop with Blender 5.2+.
