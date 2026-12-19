// OpenReel-inspired editing model for SanRemes.
//
// Attribution: feature concepts (multi-track timeline, transitions, effects,
// keyframes, text/karaoke, beat markers, ducking, LUT/export presets,
// undo/autosave, project import/export, MCP edit actions) were inspired by
// OpenReel Video by Augani (https://github.com/Augani/openreel-video),
// MIT License. This file is an original SanRemes implementation; no OpenReel
// source code was copied.
import type { Clip, Timeline } from "./video-pipeline.ts";

export type TrackKind = "video" | "audio" | "text" | "graphics";
export type TransitionType = "cut" | "crossfade" | "dip-black" | "dip-white" | "wipe" | "slide";
export type TextAnimation = "none" | "fade" | "typewriter" | "slide" | "bounce" | "pop" | "elastic" | "glitch";
export type Easing = "linear" | "ease-in" | "ease-out" | "ease-in-out" | "bounce" | "elastic";

export interface Transition { type: TransitionType; durationSec: number; }
export interface Effect { type: string; amount: number; }
export interface Keyframe { atSec: number; property: string; value: number; easing?: Easing; }
export interface KaraokeWord { text: string; startSec: number; endSec: number; }
export interface EditClip {
  id: string;
  source?: string;
  text?: string;
  startSec: number;          // position on timeline
  durationSec: number;       // visible duration
  trimStartSec?: number;     // source in-point
  speed?: number;            // 0.25..4
  volumeDb?: number;
  pan?: number;              // -1..1
  fadeInSec?: number;
  fadeOutSec?: number;
  transitionIn?: Transition;
  effects?: Effect[];
  keyframes?: Keyframe[];
  textAnimation?: TextAnimation;
  karaoke?: KaraokeWord[];
  color?: ColorGrade;
}
export interface Track {
  id: string; kind: TrackKind; name: string;
  hidden?: boolean; locked?: boolean; muted?: boolean; solo?: boolean;
  clips: EditClip[];
}
export interface Marker { id: string; atSec: number; label: string; kind: "beat" | "note" | "chapter"; }
export interface ColorGrade {
  brightness?: number; contrast?: number; saturation?: number;
  hue?: number; temperature?: number; lutPreset?: string; lutFile?: string;
}
export interface Ducking { enabled: boolean; thresholdDb: number; reductionDb: number; attackMs: number; releaseMs: number; }
export interface ExportPreset {
  id: string; width: number; height: number; fps: number;
  codec: "h264" | "h265" | "vp9" | "av1" | "prores";
  container: "mp4" | "webm" | "mov";
  videoBitrateKbps?: number; audioBitrateKbps?: number;
}
export interface EditProject {
  schemaVersion: 1;
  id: string; name: string; fps: number; width: number; height: number;
  loudnessLufs: number;
  tracks: Track[]; markers: Marker[];
  ducking: Ducking; color: ColorGrade; exportPreset: ExportPreset;
  createdAt: string; updatedAt: string;
}

export const EXPORT_PRESETS: Record<string, ExportPreset> = {
  "reel-1080x1920": { id: "reel-1080x1920", width: 1080, height: 1920, fps: 30, codec: "h264", container: "mp4", videoBitrateKbps: 12000, audioBitrateKbps: 192 },
  "youtube-1080p": { id: "youtube-1080p", width: 1920, height: 1080, fps: 30, codec: "h264", container: "mp4", videoBitrateKbps: 16000, audioBitrateKbps: 256 },
  "youtube-4k60": { id: "youtube-4k60", width: 3840, height: 2160, fps: 60, codec: "h265", container: "mp4", videoBitrateKbps: 45000, audioBitrateKbps: 320 },
  "square-1080": { id: "square-1080", width: 1080, height: 1080, fps: 30, codec: "h264", container: "mp4", videoBitrateKbps: 10000, audioBitrateKbps: 192 },
  "web-720p": { id: "web-720p", width: 1280, height: 720, fps: 30, codec: "vp9", container: "webm", videoBitrateKbps: 5000, audioBitrateKbps: 160 },
  "prores-proxy": { id: "prores-proxy", width: 1920, height: 1080, fps: 30, codec: "prores", container: "mov", audioBitrateKbps: 320 },
};

/** Built-in colour looks as grade parameters (not copied LUT files). */
export const LUT_PRESETS: Record<string, ColorGrade> = {
  none: {},
  warm: { brightness: 0.02, contrast: 1.05, saturation: 1.12, temperature: 0.15 },
  cool: { brightness: 0, contrast: 1.04, saturation: 1.05, temperature: -0.15 },
  cinematic: { brightness: -0.02, contrast: 1.14, saturation: 0.88, temperature: -0.05 },
  vivid: { brightness: 0.03, contrast: 1.1, saturation: 1.35 },
  mono: { saturation: 0, contrast: 1.12 },
  vintage: { brightness: 0.04, contrast: 0.94, saturation: 0.78, temperature: 0.1 },
};

const now = () => new Date().toISOString();
let seq = 0;
const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(++seq).toString(36)}`;

export function createProject(name = "Untitled edit", presetId = "reel-1080x1920"): EditProject {
  const preset = EXPORT_PRESETS[presetId] ?? EXPORT_PRESETS["reel-1080x1920"]!;
  return {
    schemaVersion: 1, id: uid("project"), name, fps: preset.fps,
    width: preset.width, height: preset.height, loudnessLufs: -14,
    tracks: [
      { id: "v1", kind: "video", name: "Video 1", clips: [] },
      { id: "a1", kind: "audio", name: "Music", clips: [] },
      { id: "t1", kind: "text", name: "Text", clips: [] },
    ],
    markers: [],
    ducking: { enabled: true, thresholdDb: -24, reductionDb: 9, attackMs: 20, releaseMs: 300 },
    color: {}, exportPreset: { ...preset }, createdAt: now(), updatedAt: now(),
  };
}

export function projectDuration(p: EditProject): number {
  return Math.max(0, ...p.tracks.flatMap((t) => t.clips.map((c) => c.startSec + c.durationSec)));
}

export function validateProject(p: EditProject): string[] {
  const errors: string[] = [];
  if (p.schemaVersion !== 1) errors.push(`unsupported schemaVersion ${p.schemaVersion}`);
  if (!p.name.trim()) errors.push("project name is required");
  if (p.width % 2 || p.height % 2) errors.push("width/height must be even");
  if (!(p.fps > 0 && p.fps <= 120)) errors.push("fps must be 1..120");
  const ids = new Set<string>();
  for (const track of p.tracks) {
    if (ids.has(track.id)) errors.push(`duplicate track id ${track.id}`);
    ids.add(track.id);
    const sorted = [...track.clips].sort((a, b) => a.startSec - b.startSec);
    sorted.forEach((clip, i) => {
      if (ids.has(clip.id)) errors.push(`duplicate clip id ${clip.id}`);
      ids.add(clip.id);
      if (clip.startSec < 0) errors.push(`${clip.id}: negative start`);
      if (!(clip.durationSec > 0)) errors.push(`${clip.id}: duration must be positive`);
      if ((track.kind === "video" || track.kind === "audio") && !clip.source) errors.push(`${clip.id}: media clip needs source`);
      if (track.kind === "text" && !clip.text && !clip.karaoke?.length) errors.push(`${clip.id}: text clip needs text or karaoke`);
      if (clip.speed !== undefined && (clip.speed < 0.25 || clip.speed > 4)) errors.push(`${clip.id}: speed must be 0.25..4`);
      if (clip.pan !== undefined && (clip.pan < -1 || clip.pan > 1)) errors.push(`${clip.id}: pan must be -1..1`);
      if (clip.transitionIn && clip.transitionIn.durationSec > clip.durationSec) errors.push(`${clip.id}: transition longer than clip`);
      const kf = clip.keyframes ?? [];
      if (kf.some((k, j) => j > 0 && k.atSec < kf[j - 1]!.atSec)) errors.push(`${clip.id}: keyframes must be sorted`);
      if (kf.some((k) => k.atSec < 0 || k.atSec > clip.durationSec)) errors.push(`${clip.id}: keyframe outside clip`);
      for (const w of clip.karaoke ?? []) if (w.endSec <= w.startSec) errors.push(`${clip.id}: karaoke word "${w.text}" end must be after start`);
      const prev = sorted[i - 1];
      if (prev && clip.startSec < prev.startSec + prev.durationSec) {
        const overlap = prev.startSec + prev.durationSec - clip.startSec;
        const allowed = clip.transitionIn?.durationSec ?? 0;
        if (overlap > allowed + 0.001) errors.push(`${track.id}: clips ${prev.id}/${clip.id} overlap ${overlap.toFixed(2)}s beyond transition`);
      }
    });
  }
  for (const m of p.markers) if (m.atSec < 0) errors.push(`marker ${m.id}: negative time`);
  if (p.color.lutPreset && !(p.color.lutPreset in LUT_PRESETS) && !p.color.lutFile) errors.push(`unknown LUT preset ${p.color.lutPreset}`);
  return errors;
}

export type EditAction =
  | { type: "add_track"; track: Track }
  | { type: "add_clip"; trackId: string; clip: EditClip }
  | { type: "remove_clip"; clipId: string }
  | { type: "move_clip"; clipId: string; startSec: number; trackId?: string }
  | { type: "trim_clip"; clipId: string; trimStartSec?: number; durationSec?: number }
  | { type: "split_clip"; clipId: string; atSec: number }
  | { type: "set_transition"; clipId: string; transition: Transition }
  | { type: "add_effect"; clipId: string; effect: Effect }
  | { type: "add_keyframe"; clipId: string; keyframe: Keyframe }
  | { type: "add_text"; trackId?: string; clip: EditClip }
  | { type: "add_karaoke"; trackId?: string; clip: EditClip }
  | { type: "add_beat_markers"; bpm: number; offsetSec?: number; durationSec?: number }
  | { type: "set_ducking"; ducking: Partial<Ducking> }
  | { type: "set_color"; color: ColorGrade }
  | { type: "set_export_preset"; presetId: string };

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function findClip(p: EditProject, clipId: string): { track: Track; clip: EditClip; index: number } {
  for (const track of p.tracks) {
    const index = track.clips.findIndex((c) => c.id === clipId);
    if (index >= 0) return { track, clip: track.clips[index]!, index };
  }
  throw new Error(`unknown clip ${clipId}`);
}
function findTrack(p: EditProject, trackId: string): Track {
  const track = p.tracks.find((t) => t.id === trackId);
  if (!track) throw new Error(`unknown track ${trackId}`);
  if (track.locked) throw new Error(`track ${trackId} is locked`);
  return track;
}

/** Immutable edit: returns a new validated project, input untouched. */
export function applyEditAction(project: EditProject, action: EditAction): EditProject {
  const p = clone(project);
  switch (action.type) {
    case "add_track": p.tracks.push(clone(action.track)); break;
    case "add_clip": findTrack(p, action.trackId).clips.push(clone(action.clip)); break;
    case "add_text": case "add_karaoke": {
      const track = action.trackId ? findTrack(p, action.trackId)
        : p.tracks.find((t) => t.kind === "text" && !t.locked) ?? (() => { const t: Track = { id: uid("text"), kind: "text", name: "Text", clips: [] }; p.tracks.push(t); return t; })();
      track.clips.push(clone(action.clip)); break;
    }
    case "remove_clip": { const f = findClip(p, action.clipId); findTrack(p, f.track.id); f.track.clips.splice(f.index, 1); break; }
    case "move_clip": {
      const f = findClip(p, action.clipId); findTrack(p, f.track.id);
      if (action.trackId && action.trackId !== f.track.id) {
        const dest = findTrack(p, action.trackId);
        f.track.clips.splice(f.index, 1); f.clip.startSec = action.startSec; dest.clips.push(f.clip);
      } else f.clip.startSec = action.startSec;
      break;
    }
    case "trim_clip": {
      const { clip, track } = findClip(p, action.clipId); findTrack(p, track.id);
      if (action.trimStartSec !== undefined) clip.trimStartSec = action.trimStartSec;
      if (action.durationSec !== undefined) clip.durationSec = action.durationSec;
      break;
    }
    case "split_clip": {
      const f = findClip(p, action.clipId); findTrack(p, f.track.id);
      const offset = action.atSec - f.clip.startSec;
      if (offset <= 0 || offset >= f.clip.durationSec) throw new Error("split point must be inside the clip");
      const speed = f.clip.speed ?? 1;
      const right: EditClip = { ...clone(f.clip), id: `${f.clip.id}-b`, startSec: action.atSec,
        durationSec: f.clip.durationSec - offset, trimStartSec: (f.clip.trimStartSec ?? 0) + offset * speed,
        transitionIn: undefined, keyframes: (f.clip.keyframes ?? []).filter((k) => k.atSec >= offset).map((k) => ({ ...k, atSec: k.atSec - offset })) };
      f.clip.durationSec = offset;
      f.clip.keyframes = (f.clip.keyframes ?? []).filter((k) => k.atSec <= offset);
      f.track.clips.splice(f.index + 1, 0, right);
      break;
    }
    case "set_transition": { const f = findClip(p, action.clipId); findTrack(p, f.track.id); f.clip.transitionIn = clone(action.transition); break; }
    case "add_effect": { const f = findClip(p, action.clipId); findTrack(p, f.track.id); (f.clip.effects ??= []).push(clone(action.effect)); break; }
    case "add_keyframe": {
      const f = findClip(p, action.clipId); findTrack(p, f.track.id);
      (f.clip.keyframes ??= []).push(clone(action.keyframe));
      f.clip.keyframes.sort((a, b) => a.atSec - b.atSec);
      break;
    }
    case "add_beat_markers": {
      if (!(action.bpm > 0 && action.bpm <= 300)) throw new Error("bpm must be 1..300");
      const duration = action.durationSec ?? projectDuration(p);
      const step = 60 / action.bpm;
      p.markers = p.markers.filter((m) => m.kind !== "beat");
      for (let t = action.offsetSec ?? 0, i = 1; t <= duration + 0.001; t += step, i++) {
        p.markers.push({ id: `beat-${i}`, atSec: Math.round(t * 1000) / 1000, label: `Beat ${i}`, kind: "beat" });
      }
      break;
    }
    case "set_ducking": p.ducking = { ...p.ducking, ...action.ducking }; break;
    case "set_color": p.color = { ...p.color, ...action.color }; break;
    case "set_export_preset": {
      const preset = EXPORT_PRESETS[action.presetId];
      if (!preset) throw new Error(`unknown export preset ${action.presetId}; known: ${Object.keys(EXPORT_PRESETS).join(", ")}`);
      p.exportPreset = { ...preset }; p.width = preset.width; p.height = preset.height; p.fps = preset.fps;
      break;
    }
    default: throw new Error(`unknown edit action ${(action as { type?: string }).type}`);
  }
  for (const track of p.tracks) track.clips.sort((a, b) => a.startSec - b.startSec);
  p.markers.sort((a, b) => a.atSec - b.atSec);
  p.updatedAt = now();
  const errors = validateProject(p);
  if (errors.length) throw new Error(errors.join("; "));
  return p;
}

/** Undo/redo history with autosave envelope. */
export class EditHistory {
  private past: EditProject[] = [];
  private future: EditProject[] = [];
  current: EditProject;
  private limit: number;
  constructor(current: EditProject, limit = 100) { this.current = current; this.limit = limit; }
  apply(action: EditAction): EditProject {
    const next = applyEditAction(this.current, action);
    this.past.push(this.current); if (this.past.length > this.limit) this.past.shift();
    this.future = []; this.current = next; return next;
  }
  undo(): EditProject {
    const prev = this.past.pop(); if (!prev) return this.current;
    this.future.push(this.current); this.current = prev; return prev;
  }
  redo(): EditProject {
    const next = this.future.pop(); if (!next) return this.current;
    this.past.push(this.current); this.current = next; return next;
  }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  autosave(): string {
    return JSON.stringify({ kind: "sanremes-edit-autosave", savedAt: now(), current: this.current, past: this.past.slice(-20), future: this.future });
  }
  static fromAutosave(json: string): EditHistory {
    const raw = JSON.parse(json) as { current: EditProject; past?: EditProject[]; future?: EditProject[] };
    const history = new EditHistory(importProject(raw.current));
    history.past = (raw.past ?? []).map((p) => importProject(p));
    history.future = (raw.future ?? []).map((p) => importProject(p));
    return history;
  }
}

export function exportProject(p: EditProject): string {
  const errors = validateProject(p);
  if (errors.length) throw new Error(errors.join("; "));
  return JSON.stringify({ kind: "sanremes-edit-project", exportedAt: now(), project: p }, null, 2);
}

/** Import current schema, an export/autosave envelope, or a legacy Timeline. */
export function importProject(input: unknown): EditProject {
  const raw = typeof input === "string" ? JSON.parse(input) as unknown : input;
  const obj = raw as Record<string, unknown>;
  const inner = (obj.project ?? obj.current ?? obj) as Record<string, unknown>;
  if (Array.isArray(inner.clips) && !Array.isArray(inner.tracks)) {
    const legacy = inner as unknown as Timeline;
    const p = createProject("Imported timeline");
    p.width = legacy.width; p.height = legacy.height; p.loudnessLufs = legacy.loudnessLufs;
    let at = 0;
    p.tracks[0]!.clips = legacy.clips.map((c, i) => {
      const clip: EditClip = { id: `clip-${i + 1}`, source: c.source, startSec: at, durationSec: c.endSec - c.startSec, trimStartSec: c.startSec };
      at += clip.durationSec; return clip;
    });
    if (legacy.musicFile) p.tracks[1]!.clips = [{ id: "music-1", source: legacy.musicFile, startSec: 0, durationSec: at }];
    return p;
  }
  const p = inner as unknown as EditProject;
  if (!p || !Array.isArray(p.tracks)) throw new Error("not an edit project (missing tracks)");
  const merged: EditProject = { ...createProject(p.name ?? "Imported edit"), ...clone(p), schemaVersion: 1 };
  const errors = validateProject(merged);
  if (errors.length) throw new Error(errors.join("; "));
  return merged;
}

function assTime(sec: number): string {
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return `${h}:${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
}
const assEscape = (text: string) => text.replace(/[{}]/g, "").replace(/\n/g, "\\N");

/** ASS subtitles: karaoke word highlighting + simple text animations. */
export function projectToAss(p: EditProject): string {
  const lines = [
    "[Script Info]", "ScriptType: v4.00+", `PlayResX: ${p.width}`, `PlayResY: ${p.height}`, "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,Arial,${Math.round(p.height / 24)},&H00FFFFFF,&H0000FFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,3,1,2,40,40,${Math.round(p.height / 12)},1`,
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  for (const track of p.tracks.filter((t) => t.kind === "text" && !t.hidden)) {
    for (const clip of track.clips) {
      const start = clip.startSec, end = clip.startSec + clip.durationSec;
      if (clip.karaoke?.length) {
        const words = clip.karaoke.map((w) => `{\\k${Math.max(1, Math.round((w.endSec - w.startSec) * 100))}}${assEscape(w.text)}`).join(" ");
        lines.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Default,,0,0,0,,${words}`);
      } else if (clip.text) {
        const anim = clip.textAnimation ?? "fade";
        const tag = anim === "fade" ? "{\\fad(200,200)}" : anim === "pop" || anim === "bounce" || anim === "elastic"
          ? "{\\fscx60\\fscy60\\t(0,250,\\fscx100\\fscy100)}" : anim === "slide" ? `{\\move(0,${Math.round(p.height * 0.85)},${Math.round(p.width / 2)},${Math.round(p.height * 0.85)})}` : "";
        const text = anim === "typewriter"
          ? [...clip.text].map((ch, i) => `{\\alpha&HFF&\\t(${Math.round(i * clip.durationSec * 1000 / Math.max(1, clip.text!.length))},${Math.round((i + 1) * clip.durationSec * 1000 / Math.max(1, clip.text!.length))},\\alpha&H00&)}${assEscape(ch)}`).join("")
          : assEscape(clip.text);
        lines.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Default,,0,0,0,,${tag}${text}`);
      }
    }
  }
  return lines.join("\n") + "\n";
}

/** Flatten the multi-track project to the render Timeline (main video track,
 * first music clip, generated ASS for text/karaoke). Overlay/graphics tracks
 * stay in the project model; the FFmpeg compiler renders the main track. */
export function projectToTimeline(p: EditProject): Timeline {
  const errors = validateProject(p);
  if (errors.length) throw new Error(errors.join("; "));
  const video = p.tracks.find((t) => t.kind === "video" && !t.hidden && t.clips.length);
  if (!video) throw new Error("project has no visible video track clips");
  const clips: Clip[] = [...video.clips].sort((a, b) => a.startSec - b.startSec).map((c) => ({
    source: c.source!, startSec: c.trimStartSec ?? 0,
    endSec: (c.trimStartSec ?? 0) + c.durationSec * (c.speed ?? 1),
    speed: c.speed, volumeDb: c.volumeDb, pan: c.pan,
    fadeInSec: c.fadeInSec, fadeOutSec: c.fadeOutSec,
    transitionIn: c.transitionIn, effects: c.effects,
    color: { ...(p.color.lutPreset ? LUT_PRESETS[p.color.lutPreset] : {}), ...p.color, ...c.color },
  }));
  const music = p.tracks.find((t) => t.kind === "audio" && !t.hidden && !t.muted && t.clips.length)?.clips[0];
  const hasText = p.tracks.some((t) => t.kind === "text" && !t.hidden && t.clips.length);
  return {
    clips, width: p.exportPreset.width, height: p.exportPreset.height,
    loudnessLufs: p.loudnessLufs, musicFile: music?.source,
    captionsAss: hasText ? projectToAss(p) : undefined,
    ducking: p.ducking, exportPreset: p.exportPreset, markers: p.markers,
  };
}

/** MCP-style tool catalogue for agent edit actions. */
export const MCP_EDIT_TOOLS = [
  "add_track", "add_clip", "remove_clip", "move_clip", "trim_clip", "split_clip",
  "set_transition", "add_effect", "add_keyframe", "add_text", "add_karaoke",
  "add_beat_markers", "set_ducking", "set_color", "set_export_preset",
].map((name) => ({
  name: `edit_${name}`,
  description: `Apply the ${name.replace(/_/g, " ")} edit action to the current SanRemes edit project (validated, undoable, autosaved).`,
  inputSchema: { type: "object", required: ["action"], properties: { action: { type: "object", properties: { type: { const: name } }, required: ["type"] } } },
}));

export function applyMcpEditAction(history: EditHistory, toolName: string, args: { action?: EditAction }): EditProject {
  const expected = toolName.replace(/^edit_/, "");
  if (!args.action || args.action.type !== expected) throw new Error(`tool ${toolName} needs action.type "${expected}"`);
  return history.apply(args.action);
}
