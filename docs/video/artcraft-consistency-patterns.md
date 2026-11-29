# ArtCraft consistency patterns for SanRemes

Studied from [storytold/artcraft](https://github.com/storytold/artcraft)
(commit `17ae36b`, 2026-11-28; 42,643 stars, verified 2026-11-29;
dual MIT OR Apache-2.0). ArtCraft is "the IDE for artists": compose in 2D,
stage scenes in 3D, then generate with a 62-model catalog. No ArtCraft code
is copied into SanRemes — only the patterns below are ported, as original
TypeScript in `server/video/consistency.ts`. Attribution lives in
`third_party/artcraft/README.md`.

ArtCraft's core insight, and the one that matters for SanRemes, is that
consistency is built **before** generation, not prompted after it: the artist
stages the scene (location, characters, poses, camera, depth) as a concrete
composition, snapshots that composition as a reference frame, and only then
asks a model to render it. The model is never asked to invent the scene from
text alone. SanRemes cannot run ArtCraft's 3D stage or its paid models, so
this doc maps each feature to what the local, free-only pipeline can do
today, and names what stays out of reach until a paid model exists.

## The Zero Signal pipeline this maps onto

SanRemes's series pipeline (see
`~/workspace/research_notes/ai-series-consistency-voice-quality-20260926-0832/report.md`):
identity kit (5–7 reference images per character) → verbatim prompt block
(style + lighting + wardrobe pasted word-for-word into every clip) →
frame chaining (clip N's last frame = clip N+1's first frame, with a
pose-continuity sentence) → frame-15 audit (frame ~15 of each clip checked
against the master kit) → voice-first ordering and mix. The ArtCraft
features below slot into the first four steps; voice is out of scope here
(ArtCraft has no voice-locking feature; the pipeline's voice rules stand).

## Feature map

### 1. Image to Location

ArtCraft: place virtual actors in a consistent environment and plan multiple
shots in the same room. One location plate is built once; every shot is
staged inside it, so walls, props, and light direction cannot drift between
shots.

Zero Signal mapping: the **location lock**. `LocationLock` in
`server/video/consistency.ts` is the text form of the plate — a fixed
location description plus its key props — and `buildLocationLockBlock`
pastes it verbatim into every clip prompt, the same way the identity kit
is pasted. The planner (`planSceneShots`) keeps every shot in that one
location; a shot that needs a different room needs a different lock.

Can do today: yes — prompt text + local keyframe generation. The canon
keyframe for a shot is generated from the location block with the local
image pipeline (`server/image/image.ts`), and that keyframe becomes the
start frame for the clip.
Needs a paid model: nothing. A true 3D room (walk the camera around one
modelled set) needs ArtCraft's scene editor or a world model such as
Marble — paid, not ported.

### 2. Character Identity Transfer

ArtCraft: use a posed mannequin to guide the placement and pose of a
character. The mannequin carries position and pose; the character's
identity (face, hair, wardrobe) is transferred onto it, so identity and
pose are controlled independently instead of being one entangled prompt.

Zero Signal mapping: **identity kit + pose split**. The module keeps the
two apart by construction: `CharacterIdentityKit` (appearance, wardrobe,
signature prop — never changes) and `CharacterPose` (pose, position,
depth, expression — changes per shot). `buildClipPrompt` renders them as
separate blocks, so a new pose never rewrites the face description.
`buildReferenceRoles` ports ArtCraft's reference-role discipline ("Image 1
provides character face and hair only") so a reference image is never
asked to do two jobs at once.

Can do today: yes — prompt structure + local keyframes. The local image
models have no identity-embedding feature (no IP-Adapter/LoRA wiring in
`server/image/`), so identity is held by the verbatim block plus the
reference keyframe, not by a model feature.
Needs a paid model: true identity locking (Kling Elements, Runway
References, Vidu R2V) — the model holds the face across clips. Local
diffusion can approximate it later with IP-Adapter or a character LoRA;
that is engine work, not this module.

### 3. Character Posing

ArtCraft: pose characters and set the camera before generating the final
shot. The scene editor has a pose mode (forward-kinematics posing of the
rig, toggled from `PoseModeSelector`) and a character animation manager;
posing happens on the mannequin, generation happens after.

Zero Signal mapping: **pose-continuity sentences + shot planning**.
`planSceneShots` records each shot's `endPose` (where each character ends
the shot); `buildClipPrompt` turns the previous shot's end pose into a
continuity sentence ("arms already raised …, continuing from the previous
shot's final frame; do not reset the pose") — the text form of ArtCraft's
posed mannequin carried across the seam. The planner also warns when a
character first appears mid-scene with no earlier pose to continue from:
composite them into the start frame instead of letting the model invent
them off-model.

Can do today: yes — prompt text and planning. A visual pose (draw the
pose, have the model follow it) is not available locally.
Needs a paid model: pose-conditioned generation (ControlNet/OpenPose on a
GPU backend, or a paid image model's pose reference). Out of scope.

### 4. Scene Blocking with Kitbashing

ArtCraft: combine 3D asset kits to control camera angles, object placement,
and depth. The scene is blocked like a film set — camera, subject, props
each placed on purpose — before any pixels are generated.

Zero Signal mapping: **the shot planner**. `planSceneShots` is the
kitbashing table in text form: per shot it fixes a camera angle (wide /
medium / close-up / over-shoulder / low / high / top-down / dutch, rotated
deterministically when not specified), each character's position in frame
and depth (foreground / midground / background), the action, and the
duration. Warnings fire on the two drift risks the research report names:
clips over 10s (drift grows inside long generations) and dialogue over
~25 words per 10s (a line that cannot fit its clip).

Can do today: yes — planning + prompt text. The local pipeline renders
the planned keyframe per shot; the planner is what stops two consecutive
shots from accidentally sharing a camera or losing a character's depth.
Needs a paid model: a real 3D stage (ArtCraft's `pagescene` editor) and
multi-shot storyboard generation (Kling 3.0 storyboard mode). Not ported.

### 5. 3D Image Compositing

ArtCraft: layer backdrops, foregrounds, and props in 3D to build
compositions with depth. The scene editor (`pagescene`, a Three.js-based
3D editor with camera controls, focal-length display, and an outliner)
renders the composed frame, and `snapShotOfCurrentFrame` hands that frame
to generation as a reference image — the composition is decided visually,
then rendered by the model.

Zero Signal mapping: **start-frame discipline**. SanRemes has no 3D
editor, so the composition is decided in the shot plan (camera +
placement + depth) and realised as a local keyframe: generate the keyframe
from the clip prompt, audit it, then animate from it. The keyframe is the
poor-man's snapshot — it carries the composition into the clip the way
ArtCraft's snapshot does.

Can do today: partially — the plan and the keyframe; no 3D placement UI.
Needs a paid model: image-to-video from the keyframe (local Motion is
ffmpeg Ken Burns-style animation, not AI motion). A 3D stage would need a
Three.js scene editor; that is a product decision, not a port.

### 6. Background Removal

ArtCraft: isolate subjects to use as props, layers, or backdrops in 2D and
3D scenes. Server endpoint `POST /v1/generate/image/remove_background`,
backed by fal-ai's rembg endpoint (`fal-ai/imageutils/rembg`).

Zero Signal mapping: **cutout references**. A cut-out character (subject
without background) is the cleanest identity reference: it can be
composited into any start frame without dragging the old background along.
SanRemes does not port this as code — the upstream implementation is a
paid fal.ai call, and no local removal backend exists in the repo.

Can do today: no. The honest local analogue is a rembg sidecar (the
open-source rembg model, u2net weights) or an on-device segmentation
model; neither is installed or wired, and adding one is a separate
backend decision. ffmpeg alone cannot do it (chroma-key only works on a
flat-colour background).
Needs a paid model: only if done through a provider; the free path is a
local rembg sidecar, still to be decided.

### 7. Prompt and canvas editing

ArtCraft: start with a text prompt, then refine with the canvas and scene
tools. Prompted image editing ("describe changes", e.g. Nano Banana Pro,
GPT Image), canvas image editing (drawing, masks, inpainting to guide
exactly where an image changes), image-to-video from a composed frame,
and a prompt box that takes multiple reference images (`RefImage`, with a
per-model `maxImagePromptCount`) — each with an explicit role.

Zero Signal mapping: **verbatim blocks + reference roles + local
regeneration**. The module's blocks are the prompt discipline; the local
image pipeline regenerates from a canon plate via img2img-style prompt
reuse (new prompt, same locked blocks) rather than from text alone. Mask
and inpainting guidance has no local equivalent today.

Can do today: prompt discipline and reference roles, yes. Canvas masks /
inpainting, no.
Needs a paid model: prompted editing (Nano Banana, GPT Image) and true
inpainting are paid-provider features. A local inpainting path would need
an inpainting-capable local model wired into `server/image/`; not this
module.

## What SanRemes can do today vs what needs a paid model

| Capability | Today (free, local) | Needs a paid model |
|---|---|---|
| Identity kit as verbatim prompt blocks | Yes — `buildCharacterIdentityBlock` | True identity lock (Kling Elements / Runway References / Vidu R2V) |
| Location lock | Yes — `buildLocationLockBlock` | A modelled 3D room / Marble world |
| Pose continuity across seams | Yes — end-pose chaining in `buildClipPrompt` | Pose-conditioned generation |
| Scene blocking (camera / placement / depth) | Yes — `planSceneShots` | 3D stage, multi-cut storyboard generation |
| Start-frame / keyframe discipline | Yes — keyframe from the clip prompt, then animate | AI image-to-video (Kling / Veo / Sora / Seedance) |
| Frame-15 audit | Yes — `continuityChecklist` + `extractAuditFrameArgs` | Nothing; audit is local ffmpeg + eyes |
| Reference roles | Yes — `buildReferenceRoles` (max 7, Vidu's count) | Multi-reference generation itself |
| Background removal | No — needs a local rembg sidecar (undecided) | Or a paid fal.ai call (not ported) |
| Canvas masks / inpainting | No | Paid prompted editing (Nano Banana / GPT Image) |
| Voice lock / lip sync | Out of scope — pipeline's voice rules stand | Paid TTS / Sync Labs (see research report) |

## Model catalog (for the record)

ArtCraft's 62-model catalog, from its README (commit `17ae36b`). Every
entry is a paid provider model served through ArtCraft; none is integrated
into SanRemes, and the free-only rule forbids adding any of them.

| Kind | Families |
|---|---|
| Images (16) | Nano Banana, Nano Banana 2, Nano Banana Pro; GPT Image 1.5, 2, 2.5 Flare, 2.5 Sunburst; FLUX.1 [dev], [schnell], 1.1 [pro], 1.1 [pro] ultra; Seedream 4, 4.5, 5 Lite, 5.0 Pro, 5.0 Pro Ultra |
| Video (25) | Seedance 1.0 Lite, 1.5 Pro, 2.0; Kling 1.6 Pro, 2.1 Pro, 2.1 Master, 2.5 Turbo Pro, 2.6 Pro, 3.0 Pro, 3.0 Standard; Veo 2, 3, 3 Fast, 3.1, 3.1 Fast, 3.1 Lite; Sora 2, 2 Pro; Vidu Q3, Q3 Turbo; MiniMax H3, H3 Turbo, H3 Ultra; Flux 3, 3 Draft |
| Music and sound (5) | Suno Music, Remix, Sounds, Sample; Seed Audio 1.0 |
| 3D meshes (11) | Hunyuan 3D 2.0, 2.1, 3, 3 Sketch, 3.1 Pro, 3.1 Rapid, 3.1 Part, 3.1 Smart Topology; Tripo3D H3.1; Meshy 6; Rodin 2.5 Fast |
| Worlds / splats (5) | Marble 1.0, 1.0 Draft, 1.1, 1.1 Plus; TripoSplat |

Other providers inside ArtCraft: Grok (Imagine, Video), Midjourney
(images), Sora (Sora 1/2, GPT Image 1), World Labs (Marble). Planned:
Kling, Google, Runway, Luma, OpenArt, Freepik integrations.

SanRemes's free analogues stay local: sd.cpp / FastSD CPU / Diffusers for
stills (`server/image/`), ffmpeg Motion for movement (`server/motion-local.ts`),
ffmpeg assembly (`server/video/ffmpeg-ops.ts`). Where ArtCraft's catalog
names a paid model, the SanRemes answer is the pattern above, not the model.

## How to use the module

```ts
import { buildClipPrompt, continuityChecklist, extractAuditFrameArgs, planSceneShots } from "./server/video/consistency.ts";

const { shots, warnings } = planSceneShots(locationLock, beats);
for (const shot of shots) {
  const { prompt, negativePrompt } = buildClipPrompt({
    kits: [anbuKit],
    location: locationLock,
    style: seriesStyle,
    shot,
    previousEndPose: previous?.endPose,
  });
  // prompt + negativePrompt fit ImageOptions; generate the canon keyframe,
  // audit it, then animate from it.
}
const checks = continuityChecklist([anbuKit], locationLock, shots.length);
// After each clip renders: extractAuditFrameArgs(clipPath, "frame15.png"),
// pull frame 15, check it against `checks`.
```

No registration or wiring is needed: the module is pure functions, like
`server/video/ffmpeg-ops.ts`. `server/video/WIRING.md` records the call
shape for the release.
