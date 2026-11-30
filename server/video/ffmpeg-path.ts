// Where the machine's ffmpeg lives. Motion's local provider and the
// HyperFrames path share this one resolution: an explicit
// SANREMES_FFMPEG_PATH first, then ffmpeg on PATH, exactly as the local
// provider has always found it. Nothing here bundles ffmpeg: the packaged
// app ships no ffmpeg binary, so on a machine without one both local video
// paths refuse in plain words.
import { spawnSync } from "node:child_process";

export type FfmpegSource = "env" | "path" | "missing";

export interface FfmpegResolution {
  path: string | null;
  source: FfmpegSource;
}

export type FfmpegProbe = (command: string) => boolean;

function defaultProbe(command: string): boolean {
  try {
    return spawnSync(command, ["-version"], { timeout: 5000, stdio: "ignore", windowsHide: true }).status === 0;
  } catch {
    return false;
  }
}

/** The ffmpeg binary to run, and where it came from. An env path that does
 * not answer `-version` falls through to PATH instead of failing outright. */
export function resolveFfmpegPath(
  env: NodeJS.ProcessEnv = process.env,
  probe: FfmpegProbe = defaultProbe,
): FfmpegResolution {
  const fromEnv = env.SANREMES_FFMPEG_PATH?.trim();
  if (fromEnv && probe(fromEnv)) return { path: fromEnv, source: "env" };
  if (probe("ffmpeg")) return { path: "ffmpeg", source: "path" };
  return { path: null, source: "missing" };
}
