---
name: blender-threejs-export
description: "Export a Blender scene as a compressed GLB and build a standalone Three.js viewer page with orbit controls, lighting, and auto-rotate, ready to drop into a website."
---

# Three.js Export

Turn a finished Blender scene into a web-viewable 3D model: a GLB file
plus a standalone viewer HTML page the person can open in a browser or
drop into a website. The target machine is a CPU-only Windows laptop,
so keep the export small and the viewer light: Eevee-friendly
materials, no Cycles-only features, and Draco compression when the file
is big.

## When to use this skill

- The person wants a Blender model on a website, for example the
  coffee-shop tourist 3D website, a product viewer, or a portfolio page.
- The person asks for a GLB, a Three.js viewer, or an embeddable 3D
  view of a scene.
- A scene is finished and needs to leave Blender as a web asset.

## Prerequisites

- Blender is open with the MCP addon server running and the scene saved
  (see `blender-toolkit` for the connect and health-check steps).
- The model is finished: modelling done, materials assigned, transforms
  applied. Export is not the time to keep modelling.
- Node.js is installed on the machine that runs the viewer script (any
  recent version; the script has no dependencies and no build step).
- The GLB and the viewer HTML will live in the same folder, or the
  viewer will be embedded with the model inlined.

## Workflow

### 1. Check the scene and confirm the export set

Confirm what is in the scene and which objects go into the export:

```json
{"type": "get_scene_info", "params": {}}
```

```json
{"type": "list_scene_items", "params": {"query": "", "limit": 50}}
```

Apply transforms on every object being exported, name objects clearly,
and delete or hide anything that must not ship (cutter objects, test
cubes, reference empties). See `blender-toolkit` for the apply-transform
and naming scripts. Confirm the export set with the person when the
scene holds more than the model: a stray hidden object still exports
unless it is excluded.

### 2. Export the GLB with the export_scene command

Export the whole scene, or named objects only:

```json
{"type": "export_scene", "params": {"filepath": "C:/Users/Santhoshkumar/Documents/coffee-shop.glb", "format": "glb", "apply_modifiers": true}}
```

```json
{"type": "export_scene", "params": {"filepath": "C:/Users/Santhoshkumar/Documents/coffee-shop.glb", "format": "glb", "object_names": ["Counter", "Chair_01", "Chair_02"], "apply_modifiers": true}}
```

`filepath` is required. `format` is `"glb"` or `"fbx"` and defaults to
`"glb"`. `apply_modifiers` defaults to true. Keep it true unless the
scene has rigs or shape keys that must stay live: applying modifiers
bakes them into the mesh, and a rigged character exported with
modifiers applied can lose the rig controls the animator still needs.
`selection_only` exports only the selected objects when true.

GLB export includes animations, skins, and shape keys, and uses Y-up,
which is what Three.js expects. If the export errors, check the path
exists and is writable first; a bad folder is the most common cause.

### 3. Shrink a large file with Draco compression

The `export_scene` command has no Draco option. For a smaller file,
re-export through `execute_code` with the glTF exporter called
directly:

```python
import bpy

bpy.ops.export_scene.gltf(
    filepath="C:/Users/Santhoshkumar/Documents/coffee-shop.glb",
    export_format='GLB',
    export_apply=True,
    export_draco_mesh_compression_enable=True,
)
```

Draco compression needs the Draco encoder, which ships with Blender,
so no install is needed. Expect a much smaller file for dense meshes
and a barely smaller one for simple low-poly models; if the file barely
shrinks, the model was already small and the plain export is fine.
Draco needs a matching decoder in the viewer: the viewer this skill
builds includes one, so a Draco GLB made here plays in the viewer made
here. Do not hand a Draco GLB to a viewer that has no Draco decoder.

Set `export_apply=False` in the Draco call when the scene has rigs or
shape keys that must stay live, matching the rule in step 2. Asset
budgets and export presets for game models live in
`game-model-pipeline`; this skill follows them rather than inventing
its own.

### 4. Build the viewer with the shipped script

The skill ships a zero-dependency Node script at
`skills/blender-threejs-export/scripts/blender-threejs-export.mjs`.
Run it from a terminal on the machine holding the GLB:

```sh
node skills/blender-threejs-export/scripts/blender-threejs-export.mjs --glb coffee-shop.glb --title "Coffee Shop"
```

Options:

- `--glb <path>`: required, the GLB to show.
- `--out <path>`: where the viewer HTML goes. Default is next to the
  GLB, named `<basename>-viewer.html`.
- `--embed`: inline the GLB into the HTML as a base64 data URI so the
  page works on its own. Refused when the GLB is over 50 MB; link the
  file instead.
- `--title "<text>"`: caption shown on the page. Default is the GLB
  file name.
- `--no-autorotate`: turn auto-rotate off. It is on by default.
- `--background <#hex>`: page background colour. Default `#111318`.

The script checks the file exists and starts with the `glTF` magic
bytes, prints the GLB size and the output path on success, and exits
non-zero with a plain-English error otherwise. It writes a complete
standalone page: an import map pinning `three@0.160.0` from the unpkg
CDN plus the `three/addons/` path, `GLTFLoader`, `OrbitControls`,
`RoomEnvironment` image-based lighting plus one directional light,
auto-rotate that can be toggled by clicking the model or a button,
resize handling, a loading indicator, a visible error message if the
GLB fails to load, and a caption with the model title. Without
`--embed` the viewer loads the GLB by its file name relative to the
HTML file, so keep the two files together.

### 5. Verify the viewer

Open the viewer HTML in a browser and check each of these:

- The model loads and the loading indicator disappears.
- Dragging orbits the model, scrolling zooms, right-drag pans.
- Auto-rotate runs on load (unless `--no-autorotate` was passed), and
  clicking the model or the button stops and restarts it.
- Lighting looks right: no pure-black faces, no blown-out white.
- Resizing the browser window resizes the view without distortion.

If the model does not load, read the error message on the page first:
a missing file and a Draco decoder problem say different things, and
the fix follows the message. If the model loads but looks wrong
(wrong scale, wrong rotation, missing parts), the problem is in the
Blender scene, not the viewer: go back to step 1, fix the scene, and
re-export. Fix the scene, never the viewer HTML by hand.

### 6. Hand off to the website

Drop the GLB and the viewer HTML into the website's `public/` folder
and link the viewer page, or embed the viewer in an `iframe`:

```html
<iframe src="/coffee-shop-viewer.html" width="100%" height="600"></iframe>
```

Use the `--embed` viewer when the page must work as a single file with
no companion GLB next to it, and only when the GLB is under 50 MB.
Otherwise ship the two files together and link the GLB by file name;
a linked file also lets the browser cache the model separately from
the page. For a Next.js site, the GLB belongs in `public/` and the
viewer page is linked or iframed from there; the viewer itself needs
no server code and no build step.

## Check it worked

- The GLB file exists, opens in the viewer, and matches the Blender
  scene: same objects, same materials, right scale and orientation.
- Orbit, zoom, pan, and auto-rotate all work in the browser.
- The viewer shows a loading indicator while the model loads and a
  readable error if loading fails.
- The Draco export, when used, is smaller than the plain export and
  still loads in this viewer.
- The hand-off files (GLB plus viewer, or the single embedded viewer)
  open from the website folder with no missing-file errors.

## Limits

- Draco needs a matching decoder in the viewer. The script's viewer
  includes one; other viewers may not, so do not assume a Draco GLB
  plays everywhere.
- Very large GLBs (over 50 MB) must not be embedded with `--embed`:
  the script refuses, and a base64 page that big is slow to load and
  hard to share. Link the file instead.
- The viewer needs internet access for the Three.js CDN on first load.
  It is not an offline viewer unless the person self-hosts Three.js.
- Export bakes what the scene holds: Cycles-only materials, missing
  textures, and unapplied modifiers that were meant to stay live will
  not survive the trip. Check the scene before exporting, not after.
- Encoding a render to video is a different job: see `blender-toolkit`
  and the `ffmpeg` skill.
