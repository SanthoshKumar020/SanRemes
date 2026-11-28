// ffmpeg command builders: pure functions returning argv arrays, never executing.
// The caller runs them against the machine's local ffmpeg, the same way the
// local Motion provider does. Every builder takes paths as given; the caller is
// responsible for keeping them inside the bot's working folder.
export type VideoPlatform = "youtube-shorts" | "instagram-reels" | "tiktok";

export interface ExportPreset {
  platform: VideoPlatform;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string;
  /** Longest the platform accepts for this format, in seconds. Advisory: the
   * encoder does not cut the video, the caller checks the length first. */
  maxDurationSeconds: number;
}

export const EXPORT_PRESETS: Record<VideoPlatform, ExportPreset> = {
  "youtube-shorts": { platform: "youtube-shorts", width: 1080, height: 1920, fps: 30, videoCodec: "libx264", audioCodec: "aac", maxDurationSeconds: 180 },
  "instagram-reels": { platform: "instagram-reels", width: 1080, height: 1920, fps: 30, videoCodec: "libx264", audioCodec: "aac", maxDurationSeconds: 90 },
  tiktok: { platform: "tiktok", width: 1080, height: 1920, fps: 30, videoCodec: "libx264", audioCodec: "aac", maxDurationSeconds: 600 },
};

export const VERTICAL_WIDTH = 1080;
export const VERTICAL_HEIGHT = 1920;
export const VERTICAL_FPS = 30;

function checkRange(startSeconds: number, endSeconds?: number): void {
  if (!Number.isFinite(startSeconds) || startSeconds < 0) throw new RangeError("Start must be zero or more seconds.");
  if (endSeconds !== undefined) {
    if (!Number.isFinite(endSeconds) || endSeconds <= startSeconds) throw new RangeError("End must be more seconds than the start.");
  }
}

function time(value: number): string {
  return String(value);
}

/** Colons and backslashes end an ffmpeg filter option, so paths inside a filter escape them. */
export function escapeFilterPath(path: string): string {
  return path.replace(/\\/g, "\\\\").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

function verticalFilter(width = VERTICAL_WIDTH, height = VERTICAL_HEIGHT, fps = VERTICAL_FPS): string {
  return `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=${fps}`;
}

/** Extract the stretch from `startSeconds` to `endSeconds` (or to the end),
 * copying the streams without re-encoding. */
export function cutArgs(input: string, output: string, startSeconds: number, endSeconds?: number): string[] {
  checkRange(startSeconds, endSeconds);
  const args = ["-hide_banner", "-loglevel", "error", "-y", "-ss", time(startSeconds)];
  if (endSeconds !== undefined) args.push("-to", time(endSeconds));
  args.push("-i", input, "-c", "copy", output);
  return args;
}

/** Keep only the stretch from `startSeconds` to `endSeconds`, re-encoding it. */
export function trimArgs(input: string, output: string, startSeconds: number, endSeconds: number): string[] {
  checkRange(startSeconds, endSeconds);
  return [
    "-hide_banner", "-loglevel", "error", "-y",
    "-ss", time(startSeconds), "-to", time(endSeconds), "-i", input,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", output,
  ];
}

/** Fill a vertical 1080x1920 frame from any source size, cropping the sides. */
export function reframeVerticalArgs(input: string, output: string): string[] {
  return [
    "-hide_banner", "-loglevel", "error", "-y", "-i", input,
    "-vf", verticalFilter(),
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "copy",
    "-movflags", "+faststart", output,
  ];
}

/** Match the audio to a loudness target in LUFS, keeping the picture untouched. */
export function loudnessNormalizeArgs(input: string, output: string, targetLufs = -14): string[] {
  if (!Number.isFinite(targetLufs) || targetLufs >= 0 || targetLufs < -70) {
    throw new RangeError("Loudness target must be between -70 and 0 LUFS.");
  }
  return [
    "-hide_banner", "-loglevel", "error", "-y", "-i", input,
    "-af", `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11`,
    "-c:v", "copy", "-c:a", "aac", output,
  ];
}

/** Burn captions from an SRT file onto the picture, white text with a black outline. */
export function burnCaptionsArgs(input: string, srtPath: string, output: string, fontSize = 24): string[] {
  if (!Number.isFinite(fontSize) || fontSize <= 0) throw new RangeError("Caption font size must be more than zero.");
  return [
    "-hide_banner", "-loglevel", "error", "-y", "-i", input,
    "-vf", `subtitles=${escapeFilterPath(srtPath)}:force_style='FontSize=${fontSize},PrimaryColour=&HFFFFFF&,OutlineColour=&H000000&,BorderStyle=1,Outline=2'`,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "copy",
    "-movflags", "+faststart", output,
  ];
}

/** A platform's export: vertical frame, loudness-matched audio, fast-start mp4. */
export function exportArgs(platform: VideoPlatform, input: string, output: string): string[] {
  const preset = EXPORT_PRESETS[platform];
  if (!preset) throw new RangeError(`Unknown platform: ${String(platform)}`);
  return [
    "-hide_banner", "-loglevel", "error", "-y", "-i", input,
    "-vf", verticalFilter(preset.width, preset.height, preset.fps),
    "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
    "-c:v", preset.videoCodec, "-crf", "20", "-preset", "veryfast", "-pix_fmt", "yuv420p",
    "-c:a", preset.audioCodec, "-b:a", "128k",
    "-movflags", "+faststart", output,
  ];
}
