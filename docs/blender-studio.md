# Blender Studio — product videos and 3D scenes from SanRemes

The Blender Studio pack gives your bots twenty-six skills for driving
Blender on your own laptop: camera moves for product videos, Poly Haven
scenes and materials, a Three.js web export, and character, simulation,
weather, and review skills for fuller 3D work. Everything here is
free: Blender, the MCP addon, Poly Haven assets (all CC0, no key) and
ffmpeg. There is no paid step anywhere in the pack.

## What you need on your laptop (Windows)

Blender does not run inside SanRemes and is not installed on the
machine that builds SanRemes. It runs on your Windows laptop, and the
bot reaches it over your own localhost connection. One-time setup:

1. Install **Blender 5.x** from blender.org (3.0 or later works; 5.x
   is what these skills are written against).
2. Install **uv** from astral.sh, then in a terminal run
   `uvx mcp-for-blender setup`. That installs the MCP server and the
   Blender addon. (Manual route: `uvx mcp-for-blender install-addon`,
   then in Blender open Edit → Preferences → Add-ons and enable
   "Interface: MCP for Blender".)
3. Open Blender. The addon starts its server when Blender opens; the
   **MCP for Blender** tab in the N-panel shows the status and a
   **Start MCP Server** button if it is not running.
4. In SanRemes, open **Plugins → MCP servers → Add server** and paste
   this block:

```json
{
  "mcpServers": {
    "blender": {
      "command": "uvx",
      "args": ["mcp-for-blender"]
    }
  }
}
```

The server turns on once it answers with its tool list. It only works
while Blender is open on the same machine.

**Security note:** the addon listens on localhost with no login, and
the MCP server runs any Python the bot sends (`execute_blender_code`
runs arbitrary code in Blender). Keep it on localhost, never expose
port 9876 to a network, and save your .blend file before letting a
bot run code. Telemetry in the addon is opt-in; setting
`DISABLE_TELEMETRY=true` turns even its minimal record off.

## How the bot talks to Blender

The addon listens on TCP `localhost:9876` (override with the
`BLENDER_HOST` / `BLENDER_PORT` environment variables). A command is
one JSON object, `{"type": "<command>", "params": {...}}`, and the
answer is `{"status": "success", "result": ...}` or
`{"status": "error", "message": "..."}`. This was verified against
the addon's own source (protocol version 17). Commands the skills
use:

| Command | What it does |
| --- | --- |
| `ping` | Liveness check; answers `{"pong": true}`. |
| `get_scene_info` | Objects (first 10), material count. |
| `get_object_info` | One object's details. |
| `list_scene_items` | Objects, materials and collections matching a query. |
| `get_viewport_screenshot` | A picture of the current viewport. |
| `execute_code` | Runs Blender Python (`code`) with `bpy` in scope; returns captured stdout. Factory-reset code is blocked. |
| `export_scene` | Exports GLB or FBX (`filepath`, `format`, `object_names`, `selection_only`, `apply_modifiers`). GLB carries animations, skins and shape keys, Y-up. |
| `bpy_api_lookup` | Structured lookup of a Blender API name instead of guessing it. |
| `describe_node_type` | A node's properties and socket layout before wiring it. |
| `get_polyhaven_categories` | Category taxonomy for `hdris`, `textures`, `models` or `all`. |
| `search_polyhaven_assets` | Search Poly Haven, ranked by download count when unfiltered. |
| `get_polyhaven_asset_preview` | Thumbnail of one asset, before downloading the full file. |
| `download_polyhaven_asset` | Downloads and imports an asset (`asset_id`, `asset_type`, `resolution`, default `1k`). |
| `set_texture` | Applies a downloaded texture. |

The Poly Haven commands only answer when Poly Haven is enabled in the
addon — the skills check `get_polyhaven_status` first.

## The twenty-six skills

| Skill | What it does |
| --- | --- |
| `blender-turntable` | 360° orbit around a product, even speed, loops cleanly. |
| `blender-slow-zoom` | Slow eased push-in (or pull-out), fixed focal length. |
| `blender-dolly-rotate` | Dolly and orbit combined, subject kept centred. |
| `blender-crane-shot` | Vertical crane rise or descent with a slight drift. |
| `blender-dynamic-loop` | Looping clip with a moving subject, one shared period. |
| `blender-perfect-loop` | Guarantees a seamless loop; verifies first and last frames match. |
| `blender-product-polish` | Studio lighting, backdrop, material cleanup, contact shadow. |
| `blender-threejs-export` | Compressed GLB plus a standalone Three.js viewer HTML. |
| `blender-polyhaven-hdri` | Light a scene with a Poly Haven HDRI. |
| `blender-polyhaven-material` | Swap an object's material for a Poly Haven one, reversibly. |
| `blender-polyhaven-scene` | Build a whole scene from Poly Haven models. |
| `blender-polyhaven-studio` | A reusable product-studio starting scene. |
| `blender-polyhaven-texture` | Apply a Poly Haven texture with correct scale and UVs. |
| `blender-toolkit` | Shared helpers: connect, scene hygiene, render setup, geometry, materials, Mixamo retargeting, encoding. |
| `blender-character-rigging` | Rigify rigs, skin weights, stress tests, game skeletons. |
| `blender-facial-shapekeys` | ARKit 52 blendshapes, visemes, drivers, face export. |
| `blender-clothing` | Garments from the body, weights, masking, draping, poke checks. |
| `blender-hair-grooming` | Hair curves, clump and curl, shading, game hair cards. |
| `blender-simulation` | Rigid body, cloth, fluids; bake before render or export. |
| `blender-weather-fx` | Looping rain and snow, wet streets and puddles, lightning. |
| `blender-asset-qa` | The review gate: numbers check plus a visual check, before anything ships. |
| `blender-video-editing` | Video Sequencer cuts and motion tracking. |
| `blender-geometry-nodes` | Scatter, instancing, fields, zones, procedural assets. |
| `blender-retopology-uv` | Retopology, edge flow, seams, packing, texel density. |
| `blender-animation` | Keyframing, loops, baking to the game rig, root motion, mocap retarget. |
| `blender-texture-baking` | Cycles bakes: normal, AO, curvature, ID, ORM packing. |

Shared render defaults across the pack: Eevee engine (your laptop
has no GPU; Cycles on CPU is slow), 1920x1080, 24 fps, PNG sequence
into a named folder, then ffmpeg. Alpha (transparent background)
needs Film → Transparent on in render settings:

```sh
ffmpeg -framerate 24 -i frame_%04d.png -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le out.mov
ffmpeg -framerate 24 -i frame_%04d.png -c:v libvpx-vp9 -pix_fmt yuva420p -auto-alt-ref 0 out.webm
ffmpeg -framerate 24 -i frame_%04d.png -c:v libx264 -pix_fmt yuv420p out.mp4
```

For game assets rather than video, `game-model-pipeline` still owns
budgets, style bibles and export presets — the Studio pack points at
it instead of duplicating it.

## Three.js export

`blender-threejs-export` writes a GLB with `export_scene` (Draco
compression via `execute_code` when a smaller file matters) and then
runs the script shipped in the skill,
`skills/blender-threejs-export/scripts/blender-threejs-export.mjs`:

```sh
node skills/blender-threejs-export/scripts/blender-threejs-export.mjs --glb product.glb --out viewer.html
```

That writes a standalone viewer page: orbit controls, lighting,
auto-rotate, loading and error states. `--embed` inlines the GLB as
base64 for a single file (refused over 50 MB — link the file
instead). Drop the GLB and the viewer into a Next.js site's
`public/` folder to use it on a page — this is the route for the
coffee-shop tourist 3D website.

## Poly Haven — free, and credit it

Every Poly Haven asset is CC0: free to use, no account, no key.
Poly Haven asks that live API use visibly credits it, so renders and
project notes made with these skills name Poly Haven as the asset
source. The addon identifies itself to the API as `blender-mcp`.
Keep resolutions modest on this laptop — 1k to preview, 4k for
finals; 8k HDRIs are heavy on 7.2 GB of RAM.

## What is deliberately not here

Image-to-3D and multi-image-to-3D workflows are excluded: they need
a paid Meshy API key, and this project uses free tooling only. If
you hold a Meshy key yourself, that is a separate setup, not part of
this pack.

## Attribution

The workflow ideas in this pack were inspired by
[blender-skills](https://github.com/kevinbadi/blender-skills) by
kevinbadi (driving Blender through its MCP addon, camera-move skills,
Poly Haven scenes, Three.js export) and by
[blender-skills](https://github.com/EL4CTEO/blender-skills) by EL4CTEO
(MIT; the character, simulation, weather, and review workflows behind
the twelve skills added in the blender-skills import — see
`docs/blender-skills-import-notes.md`). Both repositories' files were
not copied: every skill here was written fresh for SanRemes, in its
own words and routed through the MCP addon instead of headless scripts.
The MCP server itself is
[MCP for Blender](https://github.com/ahujasid/mcp-for-blender) by
ahujasid, GPL-3.0, installed separately on your laptop; SanRemes
only talks to it over a local socket and ships none of its code.
Poly Haven assets are CC0, © Poly Haven. See also
`THIRD_PARTY_NOTICES.md`.

## Honest gaps

Nothing in this pack was verified against a live Blender: this
build machine has no Blender, no GPU and no Windows. The wire
protocol, command names and parameters were verified against the
addon's published source (protocol version 17), and the Three.js
export script was run and checked here, but the first real render
happens on your laptop. The twelve imported skills were likewise
written from the upstream skill descriptions and the author's own
Blender knowledge, not by running them: their Blender Python calls
use the stable 5.x data API, and every call that is version-specific
(Hair Dynamics and Geometry Nodes modifier inputs need 5.2+, some
Sequencer calls need 5.0+) says so in the skill. If a command
answers with an error, the skills tell the bot to read the error, fix
the script, and try again — never to guess silently.
