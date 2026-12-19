// Real edit-video executor: input clip path + plain instruction -> OpenReel
// project -> FFmpeg render (service.render: measured QA + bounded fix) ->
// MP4. Instruction parsing is deterministic keyword work, not a model:
// unknown words are reported back in `ignored`, never silently invented.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { applyEditAction, createProject, projectToTimeline, type EditProject, type KaraokeWord } from "./openreel.ts";
import type { RenderResult } from "./service.ts";

const execFileAsync = promisify(execFile);

export interface MediaProbe { durationSec: number; width: number; height: number; hasAudio: boolean; hasVideo: boolean }

export async function probeMedia(file: string): Promise<MediaProbe> {
  if (!existsSync(file)) throw new Error(`input clip not found: ${file}`);
  const { stdout } = await execFileAsync("ffprobe", [
    "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height",
    "-of", "json", file,
  ], { timeout: 60_000 });
  const raw = JSON.parse(String(stdout)) as {
    format?: { duration?: string };
    streams?: Array<{ codec_type?: string; width?: number; height?: number }>;
  };
  const video = raw.streams?.find((s) => s.codec_type === "video");
  return {
    durationSec: Number.parseFloat(raw.format?.duration ?? "0") || 0,
    width: video?.width ?? 0, height: video?.height ?? 0,
    hasAudio: Boolean(raw.streams?.some((s) => s.codec_type === "audio")),
    hasVideo: Boolean(video),
  };
}

export interface EditInstruction {
  presetId: string;
  width?: number; height?: number;
  caption?: string;
  karaoke: boolean;
  crossfade: boolean;
  ducking: boolean;
  colorPreset?: string;
  speed: number;
  trimStartSec: number;
  trimEndSec?: number;
  fade: boolean;
  applied: string[];
  ignored: string[];
}

const KNOWN_WORDS = new Set(("edit video reel clip short vertical portrait landscape youtube square 720p 1080p " +
  "caption captions subtitle subtitles karaoke text crossfade transition fade duck ducking music song " +
  "warm cool cinematic vivid mono speed faster slower trim cut from to second seconds sec make add with and " +
  "the a an please machi pannu podu seiyu").split(" "));

export function parseEditInstruction(instruction: string): EditInstruction {
  const t = instruction.toLowerCase();
  const applied: string[] = [];
  const out: EditInstruction = {
    presetId: "reel-1080x1920", karaoke: false, crossfade: false, ducking: false,
    speed: 1, trimStartSec: 0, fade: false, applied, ignored: [],
  };
  const caption = instruction.match(/"([^"]{1,200})"/)?.[1] ?? instruction.match(/'([^']{1,200})'/)?.[1];
  if (caption) { out.caption = caption; applied.push(`caption "${caption}"`); }
  if (/\b(vertical|reel|short|portrait)\b/.test(t)) { out.presetId = "reel-1080x1920"; applied.push("vertical reel 1080x1920"); }
  if (/\b(landscape|youtube)\b/.test(t)) { out.presetId = "youtube-1080p"; applied.push("landscape 1920x1080"); }
  if (/\bsquare\b/.test(t)) { out.presetId = "square-1080"; applied.push("square 1080x1080"); }
  if (/\b720p\b/.test(t)) {
    const vertical = out.presetId === "reel-1080x1920";
    out.width = vertical ? 720 : 1280; out.height = vertical ? 1280 : 720;
    applied.push(`720p (${out.width}x${out.height})`);
  }
  if (/\bkaraoke\b/.test(t)) { out.karaoke = true; applied.push("karaoke word-highlight captions"); }
  if (/\b(crossfade|transition)\b/.test(t)) { out.crossfade = true; applied.push("crossfade between halves"); }
  if (/\bduck/.test(t)) { out.ducking = true; applied.push("music ducking under voice"); }
  if (/\bfade\b/.test(t) && !out.crossfade) { out.fade = true; applied.push("fade in/out"); }
  for (const preset of ["warm", "cool", "cinematic", "vivid", "mono"]) {
    if (new RegExp(`\\b${preset}\\b`).test(t)) { out.colorPreset = preset; applied.push(`${preset} colour grade`); }
  }
  const speed = t.match(/([\d.]+)\s*x\b/)?.[1];
  if (speed) { out.speed = Math.min(4, Math.max(0.25, Number.parseFloat(speed))); applied.push(`speed ${out.speed}x`); }
  else if (/\bfaster\b/.test(t)) { out.speed = 1.5; applied.push("speed 1.5x"); }
  else if (/\bslower\b/.test(t)) { out.speed = 0.75; applied.push("speed 0.75x"); }
  const trim = t.match(/(?:trim|cut)?\s*(?:from\s+)?([\d.]+)\s*(?:s|sec|seconds)?\s*(?:to|-)\s*([\d.]+)\s*(?:s|sec|seconds)/);
  if (trim) {
    out.trimStartSec = Number.parseFloat(trim[1]!);
    out.trimEndSec = Number.parseFloat(trim[2]!);
    applied.push(`trim ${out.trimStartSec}s-${out.trimEndSec}s`);
  }
  out.ignored = [...new Set(t.replace(/"[^"]*"|'[^']*'/g, " ").split(/[^a-z0-9.]+/)
    .filter((w) => w && !KNOWN_WORDS.has(w) && !/^[\d.]+x?$/.test(w) &&
      !["warm", "cool", "cinematic", "vivid", "mono"].includes(w)))].slice(0, 12);
  return out;
}

export interface EditVideoOptions {
  musicFile?: string;
  name?: string;
}

export function buildEditProject(
  input: string, probe: MediaProbe, parsed: EditInstruction, opts: EditVideoOptions = {},
): EditProject {
  if (!probe.hasVideo) throw new Error("input has no video stream");
  const start = Math.min(parsed.trimStartSec, Math.max(0, probe.durationSec - 0.5));
  const end = Math.min(parsed.trimEndSec ?? probe.durationSec, probe.durationSec);
  if (end - start < 0.5) throw new Error(`usable clip too short (${(end - start).toFixed(2)}s)`);
  const visible = (end - start) / parsed.speed;
  let project = createProject(opts.name ?? "SanRemes edit", parsed.presetId);
  if (parsed.width && parsed.height) {
    project = { ...project, width: parsed.width, height: parsed.height,
      exportPreset: { ...project.exportPreset, width: parsed.width, height: parsed.height,
        codec: "h264", container: "mp4", videoBitrateKbps: 6000, audioBitrateKbps: 160 } };
  }
  const split = parsed.crossfade && visible >= 3;
  const half = visible / 2;
  const clipBase = { source: input, speed: parsed.speed,
    fadeInSec: parsed.fade ? 0.4 : undefined, fadeOutSec: parsed.fade ? 0.4 : undefined };
  project = applyEditAction(project, { type: "add_clip", trackId: "v1", clip: {
    id: "main-1", startSec: 0, durationSec: split ? half : visible, trimStartSec: start, ...clipBase } });
  if (split) {
    project = applyEditAction(project, { type: "add_clip", trackId: "v1", clip: {
      id: "main-2", startSec: half - 0.5, durationSec: half,
      trimStartSec: start + half * parsed.speed, transitionIn: { type: "crossfade", durationSec: 0.5 },
      ...clipBase } });
  }
  const total = split ? visible - 0.5 : visible;
  if (opts.musicFile) {
    if (!existsSync(opts.musicFile)) throw new Error(`music file not found: ${opts.musicFile}`);
    project = applyEditAction(project, { type: "add_clip", trackId: "a1", clip: {
      id: "music-1", source: opts.musicFile, startSec: 0, durationSec: total } });
  }
  if (parsed.caption) {
    const words = parsed.caption.split(/\s+/).filter(Boolean);
    const karaoke: KaraokeWord[] | undefined = parsed.karaoke && words.length
      ? words.map((text, i) => ({ text, startSec: (total * i) / words.length, endSec: (total * (i + 1)) / words.length }))
      : undefined;
    project = applyEditAction(project, { type: "add_karaoke", trackId: "t1", clip: {
      id: "caption-1", text: parsed.caption, karaoke, startSec: 0, durationSec: total,
      textAnimation: "fade" } });
  }
  if (parsed.colorPreset) project = applyEditAction(project, { type: "set_color", color: { lutPreset: parsed.colorPreset } });
  project = applyEditAction(project, { type: "set_ducking",
    ducking: { enabled: parsed.ducking && Boolean(opts.musicFile) } });
  return project;
}

export interface EditVideoResult {
  input: string;
  probe: MediaProbe;
  parsed: EditInstruction;
  project: EditProject;
  render: RenderResult;
  note: string;
}

export async function executeEditVideo(
  render: (timeline: ReturnType<typeof projectToTimeline>, output?: string) => Promise<RenderResult>,
  input: string, instruction: string, output?: string, opts: EditVideoOptions = {},
): Promise<EditVideoResult> {
  const probe = await probeMedia(input);
  const parsed = parseEditInstruction(instruction);
  const project = buildEditProject(input, probe, parsed, opts);
  const timeline = projectToTimeline(project);
  // Clips without an audio stream get generated silence in the FFmpeg
  // compiler instead of failing the render.
  if (!probe.hasAudio) for (const clip of timeline.clips) clip.hasAudio = false;
  const result = await render(timeline, output);
  return { input, probe, parsed, project, render: result,
    note: parsed.ignored.length
      ? `Applied: ${parsed.applied.join("; ") || "plain render"}. Not understood (ignored, not invented): ${parsed.ignored.join(", ")}`
      : `Applied: ${parsed.applied.join("; ") || "plain render"}` };
}

/** Synthetic demo sources (test pattern + tones) so the proof render needs
 * no user media: two visual halves, a voice-like tone track, a music bed. */
export async function generateDemoSources(dir: string): Promise<{ clip: string; music: string }> {
  mkdirSync(dir, { recursive: true });
  const clip = join(dir, "demo-input.mp4");
  const music = join(dir, "demo-music.wav");
  await execFileAsync("ffmpeg", ["-y",
    "-f", "lavfi", "-i", "testsrc2=size=720x1280:rate=30:duration=6",
    "-f", "lavfi", "-i", "gradients=size=720x1280:rate=30:duration=6:c0=0x1e3a8a:c1=0xf59e0b:c2=0x065f46:c3=0x7c2d12",
    "-f", "lavfi", "-i", "sine=frequency=220:duration=12",
    "-filter_complex",
    "[0:v][1:v]concat=n=2:v=1:a=0[v];[2:a]volume='if(lt(mod(t,2),1.2),0.5,0.05)':eval=frame,aresample=48000[a]",
    "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
    "-c:a", "aac", "-shortest", clip,
  ], { timeout: 180_000 });
  await execFileAsync("ffmpeg", ["-y",
    "-f", "lavfi", "-i", "sine=frequency=523.25:duration=12",
    "-f", "lavfi", "-i", "sine=frequency=659.25:duration=12",
    "-f", "lavfi", "-i", "sine=frequency=783.99:duration=12",
    "-filter_complex", "[0:a][1:a][2:a]amix=inputs=3:normalize=1,volume=0.6,aresample=48000[a]",
    "-map", "[a]", music,
  ], { timeout: 60_000 });
  mkdirSync(dirname(clip), { recursive: true });
  return { clip, music };
}
