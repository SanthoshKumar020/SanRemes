---
name: threejs
description: "Build 3D scenes, intros, backgrounds and logos with current three.js, verified against release r186. Use when the person asks for a 3D scene, a 3D intro, a 3D background, a logo animation, or WebGL work."
---

# Three.js

Build 3D scenes, intros, backgrounds and logos with three.js as it is today — release r186
(`three@0.186`), React Three Fiber 9.8 with drei 10.7, and gltf-transform 4.5 where assets
need shrinking. Examples use `WebGLRenderer` directly or through React Three Fiber; the
WebGPU and TSL section of every topic uses `WebGPURenderer`.

Source: adapted from Three.js Skills (https://github.com/CloudAI-X/threejs-skills), MIT
license. Its API notes and Common Mistakes lists are followed here; the wording is
SanRemes's own.

## When to use this skill

- The person asks for a 3D scene, a spinning logo, a 3D intro or background, or a product
  turntable.
- They ask to load a glTF model, add lights and shadows, write a shader, or make a slow
  scene faster.

Do not use it for 2D motion graphics (`motion-graphics` skill) or for cutting video
(`ffmpeg` skill). A 3D scene rendered to frames can be cut with those skills afterwards.

## Topics

| Topic | Covers |
| --- | --- |
| threejs-fundamentals | Scene, cameras, renderer setup, animation loop, object hierarchy, transforms |
| threejs-geometry | Built-in shapes, BufferGeometry, merging, instancing, BatchedMesh, points, lines |
| threejs-materials | Material types, PBR, blending, stencil, recompiles, node materials |
| threejs-lighting | Light types and physical units, shadows, HDR environments, light probes |
| threejs-textures | Loading, color spaces, UV channels, texture types, render targets, memory |
| threejs-animation | Keyframes, the animation mixer, skeletal and morph animation, blending |
| threejs-loaders | glTF with Draco, meshopt and KTX2, other formats, HDR, progress, disposal |
| threejs-shaders | ShaderMaterial and RawShaderMaterial, shader chunks, TSL and node materials |
| threejs-postprocessing | EffectComposer, built-in renderer effects, the WebGPU RenderPipeline |
| threejs-interaction | Raycasting, camera controls, transform gizmos, drag and box selection |
| threejs-performance | Measuring frame cost, draw calls, GPU memory, fill rate, compile stalls |
| threejs-react-three-fiber | React Three Fiber 9 and a verified set of drei helpers, on WebGL or WebGPU |
| threejs-asset-pipeline | gltf-transform: Draco, meshopt, KTX2, WebP, and the matching loader setup |

## Rules from r186

- `RGBELoader` became `HDRLoader`; `Clock` gave way to `Timer`; `PostProcessing` became
  `RenderPipeline`. WebGL 1 support is gone.
- The three.js docs tell LLMs to use `WebGPURenderer` with TSL for custom shaders and
  materials. Follow that for new shader work.
- Check every import path and every `THREE.*` class against the installed package before
  claiming the code runs. Training data mixes releases; the installed release is the truth.
- Dispose of geometries, materials and textures a scene no longer uses. A scene that leaks
  GPU memory is not finished.

## How to build

1. **Ask what the scene is for.** An intro loop, a background behind a title, a logo spin
   and a product viewer are different scenes with different budgets.
2. **Build the smallest working scene first.** One object, one light, one camera move —
   running — before adding materials, shadows or post-processing.
3. **Verify against the installed release.** Every example block parses as an ES module,
   every import exists in the package, and no removed or renamed API appears.
4. **Measure the cost.** Frame time, draw calls and GPU memory before delivery; a scene
   that stutters on the person's machine is not delivered.
