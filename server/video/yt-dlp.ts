// Video URL ingest: validate a link, check yt-dlp is installed, and download the
// best-quality mp4 into a caller-supplied directory. yt-dlp is an optional tool,
// never a dependency: when it is missing every call refuses in plain words.
// Full YouTube support in current yt-dlp needs a JS runtime (Deno, Node or Bun)
// installed alongside it; without one, YouTube downloads fail asking for one.
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { execFileInGroupAsync } from "../group-exec.ts";

export const YT_DLP_PERMISSION_NOTE = "Only download your own content or content you have permission to use.";

export const YT_DLP_NOT_INSTALLED =
  "yt-dlp is not installed on this machine, so no video can be downloaded. Install it from https://github.com/yt-dlp/yt-dlp and try again.";

const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;

export type VideoUrlValidation = { ok: true; url: string } | { ok: false; reason: string };

export function validateVideoUrl(raw: string): VideoUrlValidation {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, reason: "Give a video link to download." };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: "That is not a link. Paste the full video URL, starting with https://" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: "That link does not start with http:// or https://." };
  }
  if (!parsed.hostname) return { ok: false, reason: "That link has no site in it." };
  return { ok: true, url: parsed.toString() };
}

export function parseYtDlpVersion(output: string): string | null {
  const match = output.trim().match(/^(\d+\.\d+\.\d+.*)$/m);
  return match ? match[1]!.trim() : null;
}

export interface CliProbeResult {
  status: number | null;
  stdout: string;
}

export type CliProbe = (command: string, args: readonly string[]) => CliProbeResult;

function defaultProbe(command: string, args: readonly string[]): CliProbeResult {
  try {
    const result = spawnSync(command, [...args], { timeout: 10_000, encoding: "utf8", windowsHide: true });
    return { status: result.status, stdout: typeof result.stdout === "string" ? result.stdout : "" };
  } catch {
    return { status: null, stdout: "" };
  }
}

export interface YtDlpStatus {
  available: boolean;
  version?: string;
  reason: string;
}

export function ytDlpStatus(probe: CliProbe = defaultProbe): YtDlpStatus {
  const result = probe("yt-dlp", ["--version"]);
  if (result.status !== 0) return { available: false, reason: YT_DLP_NOT_INSTALLED };
  const version = parseYtDlpVersion(result.stdout);
  if (!version) return { available: false, reason: YT_DLP_NOT_INSTALLED };
  return { available: true, version, reason: "" };
}

/** Best-quality mp4 (video + audio merged when the site serves them apart), one
 * video only, named after its title and id inside the caller's directory. The
 * final `--print` line reports the file yt-dlp actually wrote. */
export function buildDownloadArgs(url: string, outDir: string): string[] {
  return [
    "--no-playlist",
    "-f", "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b",
    "--merge-output-format", "mp4",
    "-o", join(outDir, "%(title)s [%(id)s].%(ext)s"),
    "--print", "after_move:filepath",
    url,
  ];
}

export function explainYtDlpFailure(stderr: string): string {
  const text = stderr.trim();
  if (/unsupported url/i.test(text)) return "That link is not a video yt-dlp knows how to download.";
  if (/private video|video unavailable|this video is unavailable/i.test(text)) {
    return "That video is unavailable or private, so it cannot be downloaded.";
  }
  if (/sign in|log in to confirm|cookies/i.test(text)) {
    return "That video needs a sign-in to watch, so it cannot be downloaded this way.";
  }
  if (/js runtime|deno|node\.?js|bun/i.test(text) && /required|needed|install/i.test(text)) {
    return "yt-dlp needs a JS runtime (Deno, Node or Bun) installed alongside it to download from this site.";
  }
  if (/timed out|connection|network is unreachable|name resolution|temporary failure/i.test(text)) {
    return "The download failed because the network could not be reached. Check the connection and try again.";
  }
  if (!text) return "yt-dlp failed without saying why. Try again, or try a different link.";
  return `yt-dlp could not download the video: ${text.slice(-500)}`;
}

export type DownloadVideoResult = { ok: true; file: string } | { ok: false; reason: string };

export interface DownloadVideoOptions {
  probe?: CliProbe;
  run?: (file: string, args: readonly string[]) => Promise<{ stdout: string; stderr: string }>;
}

export async function downloadVideoUrl(rawUrl: string, outDir: string, options: DownloadVideoOptions = {}): Promise<DownloadVideoResult> {
  const validated = validateVideoUrl(rawUrl);
  if (!validated.ok) return validated;
  const status = ytDlpStatus(options.probe);
  if (!status.available) return { ok: false, reason: status.reason };
  mkdirSync(outDir, { recursive: true });
  const run = options.run ?? ((file: string, args: readonly string[]) => execFileInGroupAsync(file, args, { timeout: DOWNLOAD_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 }));
  try {
    const { stdout } = await run("yt-dlp", buildDownloadArgs(validated.url, outDir));
    const file = stdout.trim().split("\n").filter(Boolean).at(-1);
    if (!file) return { ok: false, reason: "yt-dlp finished but did not report a file. Check the download folder." };
    return { ok: true, file };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    const stderr = (error as { stderr?: unknown }).stderr;
    return { ok: false, reason: explainYtDlpFailure(typeof stderr === "string" ? stderr : detail) };
  }
}
