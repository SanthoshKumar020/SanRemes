export interface Clip {
  source: string; startSec: number; endSec: number;
  /** false = source has no audio stream; compiler generates silence. */
  hasAudio?: boolean;
  speed?: number; volumeDb?: number; pan?: number;
  fadeInSec?: number; fadeOutSec?: number;
  transitionIn?: { type: string; durationSec: number };
  effects?: Array<{ type: string; amount: number }>;
  color?: { brightness?: number; contrast?: number; saturation?: number; hue?: number; temperature?: number; lutPreset?: string; lutFile?: string };
}
export interface Timeline {
  clips: Clip[]; captionsFile?: string; captionsAss?: string; musicFile?: string;
  width: number; height: number; loudnessLufs: number;
  ducking?: { enabled: boolean; thresholdDb: number; reductionDb: number; attackMs: number; releaseMs: number };
  exportPreset?: { id: string; width: number; height: number; fps: number; codec: string; container: string; videoBitrateKbps?: number; audioBitrateKbps?: number };
  markers?: Array<{ id: string; atSec: number; label: string; kind: string }>;
}
export function validateTimeline(t: Timeline): string[] {
  const errors: string[] = [];
  if (!t.clips.length) errors.push("timeline has no clips");
  t.clips.forEach((c, i) => {
    if (!c.source) errors.push(`clip ${i}: no source`);
    if (c.endSec <= c.startSec) errors.push(`clip ${i}: end must be after start`);
    if (c.startSec < 0) errors.push(`clip ${i}: negative start`);
    if (c.speed !== undefined && (c.speed < 0.25 || c.speed > 4)) errors.push(`clip ${i}: speed must be 0.25..4`);
  });
  if (t.width % 2 || t.height % 2) errors.push("width/height must be even for yuv420p");
  if (t.loudnessLufs < -24 || t.loudnessLufs > -9) errors.push("loudness target outside -24..-9 LUFS");
  return errors;
}
const clipDuration = (c: Clip) => (c.endSec - c.startSec) / (c.speed ?? 1);
export function timelineDuration(t: Timeline): number {
  return t.clips.reduce((sum, c, i) => sum + clipDuration(c) - (i > 0 ? c.transitionIn?.durationSec ?? 0 : 0), 0);
}
const escapeFilterPath = (path: string) => path.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
function videoFilters(t: Timeline, c: Clip): string {
  const filters = [
    `scale=${t.width}:${t.height}:force_original_aspect_ratio=decrease`,
    `pad=${t.width}:${t.height}:(ow-iw)/2:(oh-ih)/2`, "setsar=1",
    `fps=${t.exportPreset?.fps ?? 30}`, "format=yuv420p",
  ];
  if (c.speed && c.speed !== 1) filters.push(`setpts=PTS/${c.speed}`);
  const color = c.color ?? {};
  if (color.lutFile) filters.push(`lut3d=file='${escapeFilterPath(color.lutFile)}'`);
  if (color.brightness || color.contrast || color.saturation) {
    filters.push(`eq=brightness=${color.brightness ?? 0}:contrast=${color.contrast ?? 1}:saturation=${color.saturation ?? 1}`);
  }
  if (color.hue) filters.push(`hue=h=${color.hue}`);
  if (color.temperature) filters.push(`colortemperature=temperature=${Math.round(6500 - color.temperature * 3000)}`);
  for (const effect of c.effects ?? []) {
    const a = effect.amount;
    if (effect.type === "blur") filters.push(`gblur=sigma=${Math.max(0, a)}`);
    else if (effect.type === "sharpen") filters.push(`unsharp=5:5:${a}:5:5:0`);
    else if (effect.type === "vignette") filters.push("vignette");
    else if (effect.type === "glow") filters.push(`gblur=sigma=${Math.max(1, a)},eq=brightness=0.05`);
    else if (effect.type === "chroma-key") filters.push(`chromakey=0x00FF00:${Math.min(1, Math.abs(a))}:0.1`);
    else if (effect.type === "brightness") filters.push(`eq=brightness=${a}`);
    else if (effect.type === "contrast") filters.push(`eq=contrast=${a}`);
    else if (effect.type === "saturation") filters.push(`eq=saturation=${a}`);
  }
  if (c.fadeInSec) filters.push(`fade=t=in:st=0:d=${c.fadeInSec}`);
  if (c.fadeOutSec) filters.push(`fade=t=out:st=${Math.max(0, clipDuration(c) - c.fadeOutSec)}:d=${c.fadeOutSec}`);
  return filters.join(",");
}
function audioFilters(c: Clip): string {
  const filters = ["aresample=48000"];
  let speed = c.speed ?? 1;
  while (speed > 2) { filters.push("atempo=2"); speed /= 2; }
  while (speed < 0.5) { filters.push("atempo=0.5"); speed *= 2; }
  if (speed !== 1) filters.push(`atempo=${speed}`);
  if (c.volumeDb) filters.push(`volume=${c.volumeDb}dB`);
  if (c.pan) filters.push(`stereotools=balance_in=${c.pan}`);
  if (c.fadeInSec) filters.push(`afade=t=in:st=0:d=${c.fadeInSec}`);
  if (c.fadeOutSec) filters.push(`afade=t=out:st=${Math.max(0, clipDuration(c) - c.fadeOutSec)}:d=${c.fadeOutSec}`);
  return filters.join(",");
}
const XFADE: Record<string, string> = {
  crossfade: "fade", "dip-black": "fadeblack", "dip-white": "fadewhite", wipe: "wipeleft", slide: "slideleft",
};
/** Compile timeline JSON to an FFmpeg argv (no shell string: args stay args). */
export function ffmpegArgs(t: Timeline, output: string): string[] {
  const errors = validateTimeline(t);
  if (errors.length) throw new Error(errors.join("; "));
  const args: string[] = ["-y"];
  for (const c of t.clips) args.push("-ss", String(c.startSec), "-to", String(c.endSec), "-i", c.source);
  if (t.musicFile) args.push("-stream_loop", "-1", "-i", t.musicFile);
  const n = t.clips.length;
  const parts = t.clips.map((c, i) => c.hasAudio === false
    ? `[${i}:v]${videoFilters(t, c)}[v${i}];anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${clipDuration(c).toFixed(3)}[a${i}]`
    : `[${i}:v]${videoFilters(t, c)}[v${i}];[${i}:a]${audioFilters(c)}[a${i}]`);
  const hasTransitions = t.clips.some((c, i) => i > 0 && c.transitionIn && c.transitionIn.type !== "cut" && c.transitionIn.durationSec > 0);
  if (!hasTransitions) {
    parts.push(`${t.clips.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${n}:v=1:a=1[vcat][acat]`);
  } else {
    let vPrev = "[v0]", aPrev = "[a0]", elapsed = clipDuration(t.clips[0]!);
    for (let i = 1; i < n; i++) {
      const transition = t.clips[i]!.transitionIn;
      const d = transition && transition.type !== "cut" ? transition.durationSec : 0;
      const vOut = i === n - 1 ? "[vcat]" : `[vx${i}]`;
      const aOut = i === n - 1 ? "[acat]" : `[ax${i}]`;
      if (d > 0) {
        parts.push(`${vPrev}[v${i}]xfade=transition=${XFADE[transition!.type] ?? "fade"}:duration=${d}:offset=${Math.max(0, elapsed - d)}${vOut}`);
        parts.push(`${aPrev}[a${i}]acrossfade=d=${d}${aOut}`);
      } else {
        parts.push(`${vPrev}[v${i}]concat=n=2:v=1:a=0${vOut}`);
        parts.push(`${aPrev}[a${i}]concat=n=2:v=0:a=1${aOut}`);
      }
      elapsed += clipDuration(t.clips[i]!) - d;
      vPrev = vOut; aPrev = aOut;
    }
  }
  let vLabel = "[vcat]";
  if (t.captionsFile) { parts.push(`[vcat]subtitles='${escapeFilterPath(t.captionsFile)}'[vout]`); vLabel = "[vout]"; }
  let aIn = "[acat]";
  if (t.musicFile && t.ducking?.enabled) {
    const ratio = Math.max(1, Math.round(t.ducking.reductionDb));
    parts.push(`[acat]asplit=2[adialog][akey];[${n}:a]aresample=48000,volume=0.35[amusic];` +
      `[amusic][akey]sidechaincompress=threshold=${Math.pow(10, t.ducking.thresholdDb / 20).toFixed(4)}:ratio=${ratio}:attack=${t.ducking.attackMs}:release=${t.ducking.releaseMs}[aducked];` +
      `[adialog][aducked]amix=inputs=2:duration=first:normalize=0[amix]`);
    aIn = "[amix]";
  } else if (t.musicFile) {
    parts.push(`[acat][${n}:a]amix=inputs=2:duration=first:weights=1 0.25[amix]`);
    aIn = "[amix]";
  }
  parts.push(`${aIn}loudnorm=I=${t.loudnessLufs}:TP=-1.5:LRA=11[aout]`);
  const codec = t.exportPreset?.codec ?? "h264";
  const vCodec = codec === "h265" ? "libx265" : codec === "vp9" ? "libvpx-vp9" : codec === "av1" ? "libaom-av1" : codec === "prores" ? "prores_ks" : "libx264";
  const aCodec = t.exportPreset?.container === "webm" ? "libopus" : codec === "prores" ? "pcm_s16le" : "aac";
  args.push("-filter_complex", parts.join(";"), "-map", vLabel, "-map", "[aout]", "-c:v", vCodec, "-c:a", aCodec);
  if (t.exportPreset?.videoBitrateKbps && codec !== "prores") args.push("-b:v", `${t.exportPreset.videoBitrateKbps}k`);
  if (t.exportPreset?.audioBitrateKbps && aCodec !== "pcm_s16le") args.push("-b:a", `${t.exportPreset.audioBitrateKbps}k`);
  if (codec === "h264" || codec === "h265") args.push("-pix_fmt", "yuv420p", "-movflags", "+faststart");
  args.push("-shortest", output);
  return args;
}
export interface QaReport { durationSec: number; loudnessLufs: number; blackFrameRatio: number; silenceRatio: number; captionsPresent: boolean; }
export function qaIssues(qa: QaReport, t: Timeline): string[] {
  const issues: string[] = [];
  if (Math.abs(qa.durationSec - timelineDuration(t)) > 1) issues.push("output duration differs from timeline by >1s");
  if (Math.abs(qa.loudnessLufs - t.loudnessLufs) > 2) issues.push(`loudness ${qa.loudnessLufs} LUFS off target ${t.loudnessLufs}`);
  if (qa.blackFrameRatio > 0.05) issues.push("too many black frames");
  if (qa.silenceRatio > 0.4) issues.push("too much silence — check cuts/audio");
  if ((t.captionsFile || t.captionsAss) && !qa.captionsPresent) issues.push("captions missing on sampled frames");
  return issues;
}
