// Consistency prompt builders for the Zero Signal series pipeline, after
// ArtCraft's scene-crafting features (see docs/video/artcraft-consistency-patterns.md).
// Pure functions only: they build prompt text and shot plans, never call a
// model, never touch the network, and add no dependency. The output feeds the
// existing local pipeline: prompt + negativePrompt fit server/image/image.ts
// ImageOptions (prompt cap 2000 chars), and extractAuditFrameArgs feeds the
// machine's ffmpeg the same way server/video/ffmpeg-ops.ts does.

export const CONSISTENCY_MAX_PROMPT_CHARS = 2000;

export interface CharacterIdentityKit {
  name: string;
  appearance: string;
  wardrobe: string;
  signatureProp?: string;
}

export interface LocationLock {
  name: string;
  description: string;
  keyProps?: string[];
}

export interface SeriesStyle {
  style: string;
  lighting: string;
}

export type CameraAngle =
  | "wide"
  | "medium"
  | "close-up"
  | "over-shoulder"
  | "low-angle"
  | "high-angle"
  | "top-down"
  | "dutch";

export type Depth = "foreground" | "midground" | "background";

export interface CharacterPose {
  character: string;
  pose: string;
  position: string;
  depth: Depth;
  expression?: string;
}

export interface SceneShot {
  index: number;
  camera: CameraAngle;
  action: string;
  characters: CharacterPose[];
  durationSeconds: number;
  dialogueWords?: number;
  endPose?: string;
}

export interface ShotBeat {
  action: string;
  characters: CharacterPose[];
  camera?: CameraAngle;
  durationSeconds?: number;
  dialogueWords?: number;
}

export interface ShotPlan {
  shots: SceneShot[];
  warnings: string[];
}

export interface ReferenceRole {
  label: string;
  provides: string;
}

export interface ClipPromptInput {
  kits: CharacterIdentityKit[];
  location: LocationLock;
  style: SeriesStyle;
  shot: SceneShot;
  previousEndPose?: string;
  referenceRoles?: ReferenceRole[];
}

export interface ClipPrompt {
  prompt: string;
  negativePrompt: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
}

const CAMERA_PHRASES: Record<CameraAngle, string> = {
  wide: "wide shot",
  medium: "medium shot",
  "close-up": "close-up",
  "over-shoulder": "over-the-shoulder shot",
  "low-angle": "low-angle shot",
  "high-angle": "high-angle shot",
  "top-down": "top-down shot",
  dutch: "dutch-angle shot",
};

const DEFAULT_CAMERAS: CameraAngle[] = ["wide", "medium", "close-up", "medium", "over-shoulder"];

export const STANDARD_NEGATIVE_PROMPT =
  "low resolution, blurry, distorted hands, extra fingers, melted face, watermark, subtitles, logo, text overlay, jitter, shaking camera, deformed";

export const RECOMMENDED_CLIP_SECONDS = 10;
export const MAX_DIALOGUE_WORDS_PER_10_SECONDS = 25;

function requireText(value: string | undefined, label: string): string {
  const text = value?.trim() ?? "";
  if (!text) throw new TypeError(`${label} must not be empty.`);
  return text;
}

function requireKits(kits: CharacterIdentityKit[]): CharacterIdentityKit[] {
  if (!Array.isArray(kits) || kits.length === 0) throw new TypeError("At least one character identity kit is required.");
  const names = new Set<string>();
  for (const kit of kits) {
    requireText(kit.name, "Character name");
    requireText(kit.appearance, `Appearance for ${kit.name}`);
    requireText(kit.wardrobe, `Wardrobe for ${kit.name}`);
    if (names.has(kit.name)) throw new TypeError(`Character ${kit.name} is listed twice.`);
    names.add(kit.name);
  }
  return kits;
}

/** The character's fixed description, pasted word-for-word into every clip prompt. */
export function buildCharacterIdentityBlock(kit: CharacterIdentityKit): string {
  const name = requireText(kit.name, "Character name");
  const appearance = requireText(kit.appearance, `Appearance for ${name}`);
  const wardrobe = requireText(kit.wardrobe, `Wardrobe for ${name}`);
  const prop = kit.signatureProp?.trim();
  return `CHARACTER ${name} (same in every shot): ${appearance} Wearing: ${wardrobe}.${prop ? ` Signature prop: ${prop}.` : ""}`;
}

/** The location's fixed description, pasted word-for-word into every clip prompt. */
export function buildLocationLockBlock(location: LocationLock): string {
  const name = requireText(location.name, "Location name");
  const description = requireText(location.description, `Description for ${name}`);
  const props = (location.keyProps ?? []).map((p) => p.trim()).filter(Boolean);
  return `LOCATION ${name}: ${description}.${props.length > 0 ? ` Key props: ${props.join(", ")}.` : ""}`;
}

/** The style and lighting register, pasted word-for-word into every clip prompt. */
export function buildStyleBlock(style: SeriesStyle): string {
  const text = requireText(style.style, "Style");
  const lighting = requireText(style.lighting, "Lighting");
  return `STYLE (identical in every shot): ${text} Lighting: ${lighting}.`;
}

/** One numbered job per reference image, so references never bleed roles. */
export function buildReferenceRoles(refs: ReferenceRole[]): string {
  if (!Array.isArray(refs) || refs.length === 0) throw new TypeError("At least one reference role is required.");
  if (refs.length > 7) throw new RangeError("At most 7 reference images per generation.");
  return refs
    .map((ref, i) => `Image ${i + 1} (${requireText(ref.label, "Reference label")}) provides ${requireText(ref.provides, `Role for ${ref.label}`)} only.`)
    .join(" ");
}

/** Short standard negative list; long stacks reduce motion and detail. */
export function buildNegativePrompt(extra: string[] = []): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const part of [...STANDARD_NEGATIVE_PROMPT.split(", "), ...extra]) {
    const text = part.trim().toLowerCase();
    if (text && !seen.has(text)) {
      seen.add(text);
      parts.push(text);
    }
  }
  return parts.join(", ");
}

/** Subject + Action + Scene + Camera + Style, with the locked blocks verbatim. */
export function buildClipPrompt(input: ClipPromptInput): ClipPrompt {
  const kits = requireKits(input.kits);
  const location = buildLocationLockBlock(input.location);
  const style = buildStyleBlock(input.style);
  const shot = input.shot;
  const action = requireText(shot.action, "Shot action");
  if (!Number.isFinite(shot.durationSeconds) || shot.durationSeconds <= 0) {
    throw new RangeError("Shot duration must be more than zero seconds.");
  }
  const placed = shot.characters
    .map((c) => {
      const pose = requireText(c.pose, `Pose for ${c.character}`);
      const position = requireText(c.position, `Position for ${c.character}`);
      const expression = c.expression?.trim();
      return `${c.character} ${pose} in the ${position}, ${c.depth}${expression ? `, ${expression}` : ""}`;
    })
    .join("; ");
  if (!placed) throw new TypeError("A shot needs at least one placed character.");
  const continuity = input.previousEndPose?.trim()
    ? ` Continuity: ${input.previousEndPose.trim()}, continuing from the previous shot's final frame; do not reset the pose.`
    : "";
  const roles = input.referenceRoles?.length ? ` ${buildReferenceRoles(input.referenceRoles)}` : "";
  const prompt =
    `${kits.map(buildCharacterIdentityBlock).join(" ")} ${location} ${style}` +
    ` ${placed}. Action: ${action}. Camera: ${CAMERA_PHRASES[shot.camera]}.` +
    `${continuity}${roles}`;
  if (prompt.length > CONSISTENCY_MAX_PROMPT_CHARS) {
    throw new RangeError(
      `Clip prompt is ${prompt.length} characters; the image pipeline caps prompts at ${CONSISTENCY_MAX_PROMPT_CHARS}. Shorten a fixed block.`,
    );
  }
  return { prompt, negativePrompt: buildNegativePrompt() };
}

/** Kitbash-style shot planner: camera angle, placement and depth per shot. */
export function planSceneShots(location: LocationLock, beats: ShotBeat[]): ShotPlan {
  requireText(location.name, "Location name");
  requireText(location.description, `Description for ${location.name}`);
  if (!Array.isArray(beats) || beats.length === 0) throw new TypeError("At least one shot beat is required.");
  const warnings: string[] = [];
  const seenCharacters = new Set<string>();
  const shots: SceneShot[] = beats.map((beat, i) => {
    const action = requireText(beat.action, `Action for shot ${i + 1}`);
    if (!Array.isArray(beat.characters) || beat.characters.length === 0) {
      throw new TypeError(`Shot ${i + 1} needs at least one placed character.`);
    }
    const names = new Set<string>();
    for (const c of beat.characters) {
      requireText(c.character, `Character name in shot ${i + 1}`);
      requireText(c.pose, `Pose for ${c.character} in shot ${i + 1}`);
      requireText(c.position, `Position for ${c.character} in shot ${i + 1}`);
      if (names.has(c.character)) throw new TypeError(`Character ${c.character} is placed twice in shot ${i + 1}.`);
      names.add(c.character);
    }
    const durationSeconds = beat.durationSeconds ?? RECOMMENDED_CLIP_SECONDS;
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      throw new RangeError(`Shot ${i + 1} duration must be more than zero seconds.`);
    }
    if (durationSeconds > RECOMMENDED_CLIP_SECONDS) {
      warnings.push(
        `Shot ${i + 1} runs ${durationSeconds}s; faces and hands drift inside long generations — prefer 5–10s clips.`,
      );
    }
    if (beat.dialogueWords !== undefined) {
      if (!Number.isFinite(beat.dialogueWords) || beat.dialogueWords < 0) {
        throw new RangeError(`Shot ${i + 1} dialogue word count must be zero or more.`);
      }
      const budget = Math.floor((durationSeconds / 10) * MAX_DIALOGUE_WORDS_PER_10_SECONDS);
      if (beat.dialogueWords > budget) {
        warnings.push(
          `Shot ${i + 1} has ${beat.dialogueWords} dialogue words for ${durationSeconds}s; about ${budget} fit — split the line or lengthen the clip.`,
        );
      }
    }
    for (const c of beat.characters) {
      if (i > 0 && !seenCharacters.has(c.character)) {
        warnings.push(
          `${c.character} first appears in shot ${i + 1} with no earlier pose to continue from; composite them into the start frame so the model does not invent them off-model.`,
        );
      }
      seenCharacters.add(c.character);
    }
    const camera = beat.camera ?? DEFAULT_CAMERAS[i % DEFAULT_CAMERAS.length];
    return {
      index: i + 1,
      camera,
      action,
      characters: beat.characters,
      durationSeconds,
      dialogueWords: beat.dialogueWords,
      endPose: beat.characters.map((c) => `${c.character} ${c.pose}`).join("; "),
    };
  });
  return { shots, warnings };
}

/** Frame-15 audit checklist: face, hair, wardrobe, location, light, seams. */
export function continuityChecklist(kits: CharacterIdentityKit[], location: LocationLock, shotCount: number): ChecklistItem[] {
  requireKits(kits);
  requireText(location.name, "Location name");
  if (!Number.isInteger(shotCount) || shotCount < 1) throw new RangeError("Shot count must be a whole number of one or more.");
  const items: ChecklistItem[] = [];
  for (const kit of kits) {
    items.push(
      { id: `face-${kit.name}`, label: `${kit.name}: face matches the identity kit (eyes, nose bridge, jawline)` },
      { id: `hair-${kit.name}`, label: `${kit.name}: hair colour and root colour match the identity kit` },
      { id: `wardrobe-${kit.name}`, label: `${kit.name}: wardrobe matches the identity kit` },
    );
    if (kit.signatureProp?.trim()) {
      items.push({ id: `prop-${kit.name}`, label: `${kit.name}: signature prop (${kit.signatureProp.trim()}) is present` });
    }
  }
  items.push(
    { id: "location", label: `${location.name}: location and key props match the location lock` },
    { id: "lighting", label: "Lighting register and shadow direction match the style block" },
    { id: "aspect", label: "Aspect ratio and resolution are the locked series values in every clip" },
  );
  if (shotCount > 1) {
    items.push(
      { id: "pose-seam", label: "Pose at each seam continues the previous shot's final frame (no reset)" },
      { id: "colour-seam", label: "Colour matches across each cut (colour-match in assembly)" },
      { id: "dialogue-cut", label: "No dialogue line crosses a cut" },
    );
  }
  return items;
}

/** Pull frame 15 from a clip for the identity audit, without re-encoding. */
export function extractAuditFrameArgs(input: string, output: string): string[] {
  if (!input.trim()) throw new TypeError("Input clip path must not be empty.");
  if (!output.trim()) throw new TypeError("Output frame path must not be empty.");
  return [
    "-hide_banner", "-loglevel", "error", "-y", "-i", input,
    "-vf", "select=eq(n\\,15)", "-vframes", "1", output,
  ];
}
