export interface Clip { source: string; startSec: number; endSec: number; }
export interface Timeline { clips: Clip[]; captionsFile?: string; musicFile?: string; width: number; height: number; loudnessLufs: number; }
export function validateTimeline(t: Timeline): string[] {
  const errors: string[] = [];
  if (!t.clips.length) errors.push("timeline has no clips");
  t.clips.forEach((c, i) => {
    if (!c.source) errors.push(`clip ${i}: no source`);
    if (c.endSec <= c.startSec) errors.push(`clip ${i}: end must be after start`);
    if (c.startSec < 0) errors.push(`clip ${i}: negative start`);
  });
  if (t.width % 2 || t.height % 2) errors.push("width/height must be even for yuv420p");
  if (t.loudnessLufs < -24 || t.loudnessLufs > -9) errors.push("loudness target outside -24..-9 LUFS");
  return errors;
}
export function timelineDuration(t: Timeline): number {
  return t.clips.reduce((sum, c) => sum + (c.endSec - c.startSec), 0);
}
/** Compile timeline JSON to an FFmpeg argv (no shell string: args stay args). */
export function ffmpegArgs(t: Timeline, output: string): string[] {
  const errors = validateTimeline(t);
  if (errors.length) throw new Error(errors.join("; "));
  const args: string[] = ["-y"];
  for (const c of t.clips) args.push("-ss", String(c.startSec), "-to", String(c.endSec), "-i", c.source);
  if (t.musicFile) args.push("-i", t.musicFile);
  const n = t.clips.length;
  const parts = t.clips.map((_, i) => `[${i}:v]scale=${t.width}:${t.height}:force_original_aspect_ratio=decrease,pad=${t.width}:${t.height}:(ow-iw)/2:(oh-ih)/2,setsar=1[v${i}];[${i}:a]aresample=48000[a${i}]`);
  parts.push(`${t.clips.map((_, i) => `[v${i}][a${i}]`).join("")}concat=n=${n}:v=1:a=1[vcat][acat]`);
  let vLabel = "[vcat]";
  if (t.captionsFile) { parts.push(`[vcat]subtitles=${t.captionsFile.replace(/\\/g, "/").replace(/:/g, "\\:")}[vout]`); vLabel = "[vout]"; }
  if (t.musicFile) parts.push(`[acat][${n}:a]amix=inputs=2:duration=first:weights=1 0.25[amix]`);
  const aIn = t.musicFile ? "[amix]" : "[acat]";
  parts.push(`${aIn}loudnorm=I=${t.loudnessLufs}:TP=-1.5:LRA=11[aout]`);
  args.push("-filter_complex", parts.join(";"), "-map", vLabel, "-map", "[aout]", "-c:v", "libx264", "-c:a", "aac", "-shortest", output);
  return args;
}
export interface QaReport { durationSec: number; loudnessLufs: number; blackFrameRatio: number; silenceRatio: number; captionsPresent: boolean; }
export function qaIssues(qa: QaReport, t: Timeline): string[] {
  const issues: string[] = [];
  if (Math.abs(qa.durationSec - timelineDuration(t)) > 1) issues.push("output duration differs from timeline by >1s");
  if (Math.abs(qa.loudnessLufs - t.loudnessLufs) > 2) issues.push(`loudness ${qa.loudnessLufs} LUFS off target ${t.loudnessLufs}`);
  if (qa.blackFrameRatio > 0.05) issues.push("too many black frames");
  if (qa.silenceRatio > 0.4) issues.push("too much silence — check cuts/audio");
  if (t.captionsFile && !qa.captionsPresent) issues.push("captions missing on sampled frames");
  return issues;
}
