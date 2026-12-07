/** Video analysis in the panel: what the extension can do on its own, and
 * what it asks the bot to do. The extension reads the facts (duration,
 * resolution, keyframes) with ffprobe/ffmpeg when they are on PATH and shows
 * the frames to the person; the bot gets the facts and the file's path. The
 * bot cannot see the frames through the Bot API — its messages carry text
 * only, and a file tool cannot show it media — so the brief says so instead
 * of pretending otherwise. What the bot can do from the brief: write the
 * document with its file-generation tools, and turn tutorial steps the
 * person confirms into edit and shell blocks the panel applies. */

/** Video containers the server's own frame sampler accepts (turn-video.ts). */
export const VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov"] as const;

export function isVideoFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return VIDEO_EXTENSIONS.some((extension) => lower.endsWith(extension));
}

export interface VideoFacts {
  fileName: string;
  /** Workspace-relative path of the copy the bot can reach. */
  relativePath: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
  /** Seconds into the clip each extracted keyframe was taken at. */
  frameTimes: number[];
  ffmpegAvailable: boolean;
}

/** Evenly spaced midpoints, the same sampling the server uses for an
 * attached video (4 frames by default). */
export function keyframeTimes(durationSeconds: number, count = 4): number[] {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || count <= 0) return [];
  const times: number[] = [];
  for (let index = 0; index < count; index += 1) {
    times.push(Number(((durationSeconds * (index + 0.5)) / count).toFixed(2)));
  }
  return times;
}

/** ffprobe arguments that report duration and stream sizes as JSON. */
export function ffprobeArgs(videoPath: string): string[] {
  return [
    "-v",
    "error",
    "-show_entries",
    "format=duration:stream=width,height,codec_type",
    "-of",
    "json",
    videoPath,
  ];
}

export interface FfprobeProbe {
  durationSeconds?: number;
  width?: number;
  height?: number;
}

/** Reads ffprobe's JSON. Anything unparseable or missing is left out rather
 * than guessed. */
export function parseFfprobeProbe(stdout: string): FfprobeProbe {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout) as unknown;
  } catch {
    return {};
  }
  const root = (parsed ?? {}) as { format?: { duration?: unknown }; streams?: Array<{ width?: unknown; height?: unknown; codec_type?: unknown }> };
  const duration = Number(root.format?.duration);
  const video = (root.streams ?? []).find((stream) => stream.codec_type === "video");
  const width = Number(video?.width);
  const height = Number(video?.height);
  return {
    ...(Number.isFinite(duration) && duration > 0 ? { durationSeconds: duration } : {}),
    ...(Number.isFinite(width) && width > 0 ? { width } : {}),
    ...(Number.isFinite(height) && height > 0 ? { height } : {}),
  };
}

/** ffmpeg arguments that pull one still out of the clip. */
export function ffmpegFrameArgs(videoPath: string, atSeconds: number, outPath: string): string[] {
  return ["-ss", atSeconds.toFixed(2), "-i", videoPath, "-frames:v", "1", "-q:v", "4", "-y", outPath];
}

/** True when ffmpeg answers `-version`. The caller supplies the runner so
 * this stays testable without a real ffmpeg. */
export function detectFfmpeg(run: (command: string, args: readonly string[]) => { status: number | null }): boolean {
  try {
    return run("ffmpeg", ["-version"]).status === 0;
  } catch {
    return false;
  }
}

/** The message the panel sends the bot about a video. It names the file and
 * the facts, asks for a document and tutorial steps, and says plainly that
 * the bot cannot see the frames. In Direct mode there are no document tools,
 * so the brief asks for a Markdown file or plain text instead. */
export function videoBrief(facts: VideoFacts, direct = false): string {
  const lines: string[] = [
    `Analyse this video: ${facts.relativePath} (${facts.fileName}).`,
  ];
  if (facts.durationSeconds !== undefined) {
    const minutes = Math.floor(facts.durationSeconds / 60);
    const seconds = Math.round(facts.durationSeconds % 60);
    lines.push(`Duration: ${minutes > 0 ? `${minutes}m ` : ""}${seconds}s.`);
  }
  if (facts.width !== undefined && facts.height !== undefined) lines.push(`Resolution: ${facts.width}x${facts.height}.`);
  if (facts.frameTimes.length > 0) {
    lines.push(`Keyframes were taken at ${facts.frameTimes.map((time) => `${time}s`).join(", ")} — I can see them in the panel, you cannot see them through this chat.`);
  }
  if (!facts.ffmpegAvailable) lines.push("ffmpeg is not installed on this machine, so no frames or duration were read.");
  lines.push(
    direct
      ? "Tell me what this video is most likely about from its name and these facts, and ask me for the spoken steps or the parts I want followed. " +
          "When I confirm the steps, write the document as a Markdown file with an edit block, or as plain text I can turn into a PDF or Word document with /doc, and, if it is a how-to, give me the steps as file edits and shell commands I can apply here."
      : "Tell me what this video is most likely about from its name and these facts, and ask me for the spoken steps or the parts I want followed. " +
          "When I confirm the steps, write a document about the video with your document tools and, if it is a how-to, give me the steps as file edits and shell commands I can apply here.",
  );
  return lines.join("\n");
}

/** The limit the panel shows with every video analysis, so the person is
 * never left guessing why the bot cannot describe the footage. */
export const VIDEO_LIMIT_NOTE =
  "The bot cannot watch this video: its messages carry text only, and there is no video-upload route in the Bot API yet, so no frames or spoken words reach it. What works now: the facts and keyframes above, a document written from them and from the steps you confirm, and the bot turning those steps into edits and commands. True watch-and-do needs a server upload route for the Bot API — it does not exist yet.";

/** The same limit, for Direct mode: the provider gets text only, so no
 * frames or spoken words reach it either. */
export const DIRECT_VIDEO_LIMIT_NOTE =
  "The provider cannot watch this video: it receives text only, and there is no video-upload route here, so no frames or spoken words reach it. What works now: the facts and keyframes above, a document written from them and from the steps you confirm, and the provider turning those steps into edits and commands.";
