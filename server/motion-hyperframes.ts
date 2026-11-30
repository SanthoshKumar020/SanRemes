// Motion's optional HyperFrames provider: an HTML composition rendered to mp4
// with the HyperFrames CLI. Optional in the strong sense: nothing here installs
// it, imports it, or requires it, and the local ffmpeg provider stays the
// default. When the CLI is missing, or Node is too old for it, generate()
// refuses in plain words. The prompt's sentences become title cards in a plain
// animated HTML page, which the CLI renders; it is animation, not AI footage.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { execFileInGroupAsync } from "./group-exec.ts";
import { type MotionProvider, type MotionResult } from "./motion.ts";
import { scenesFor } from "./motion-local.ts";
import { resolveFfmpegPath } from "./video/ffmpeg-path.ts";
import { buildHyperframesProject, writeHyperframesProject } from "./video/hyperframes-project.ts";

export const HYPERFRAMES_ID = "hyperframes";
export const HYPERFRAMES_MIN_NODE_MAJOR = 22;
export const HYPERFRAMES_NOT_INSTALLED =
  "HyperFrames is not installed on this machine, so no HyperFrames video can be rendered. Install it with npm install -g hyperframes (it needs Node 22 or newer) and try again.";
export const HYPERFRAMES_NODE_TOO_OLD =
  "HyperFrames needs Node 22 or newer, and this machine runs an older Node, so no HyperFrames video can be rendered.";

const RENDER_TIMEOUT_MS = 5 * 60 * 1000;
const WIDTH = 1280;
const HEIGHT = 720;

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

/** The HyperFrames CLI needs Node 22 or newer (its package.json engines field). */
export function nodeVersionOk(version = process.versions.node): boolean {
  const major = Number(version.split(".")[0]);
  return Number.isFinite(major) && major >= HYPERFRAMES_MIN_NODE_MAJOR;
}

export const HYPERFRAMES_CLI_ENV = "SANREMES_HYPERFRAMES_CLI";

/** Where the CLI comes from: an explicit path first, then a binary bundled
 * beside the packaged app, then the `hyperframes` command on PATH. No CLI
 * is bundled today, so the bundled slot is empty and PATH is what answers. */
export function resolveHyperframesCli(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env[HYPERFRAMES_CLI_ENV]?.trim();
  if (fromEnv) return fromEnv;
  const resourcesPath = env.SANREMES_RESOURCES_PATH?.trim();
  if (resourcesPath) {
    const bundled = join(resourcesPath, "hyperframes", process.platform === "win32" ? "hyperframes.cmd" : "hyperframes");
    if (existsSync(bundled)) return bundled;
  }
  return "hyperframes";
}

export interface HyperframesStatus {
  available: boolean;
  reason: string;
}

export function hyperframesStatus(cliCommand = "hyperframes", probe: CliProbe = defaultProbe): HyperframesStatus {
  if (!nodeVersionOk()) return { available: false, reason: HYPERFRAMES_NODE_TOO_OLD };
  const result = probe(cliCommand, ["--version"]);
  if (result.status !== 0) return { available: false, reason: HYPERFRAMES_NOT_INSTALLED };
  return { available: true, reason: "" };
}

/** The CLI renders a project directory; the positional argument is that
 * directory, and `-o` names the finished mp4. */
export function buildRenderArgs(projectDir: string, outFile: string): string[] {
  return ["render", projectDir, "-o", outFile];
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** One full-screen title card per scene, fading in sequence, 3 seconds each. */
export function compositionHtml(scenes: readonly string[], secondsPerScene = 3): string {
  const total = scenes.length * secondsPerScene;
  const cards = scenes.map((scene, index) => {
    const start = (index * secondsPerScene) / total * 100;
    const visible = ((index * secondsPerScene + 0.5) / total) * 100;
    const end = ((index * secondsPerScene + secondsPerScene - 0.5) / total) * 100;
    const hide = ((index + 1) * secondsPerScene / total) * 100;
    return `  <section style="animation: card-${index} ${total}s linear both;">${escapeHtml(scene)}</section>\n`
      + `  <style>@keyframes card-${index} { 0%, ${start}% { opacity: 0; } ${visible}%, ${end}% { opacity: 1; } ${hide}%, 100% { opacity: 0; } }</style>\n`;
  }).join("");
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><style>\n`
    + `body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; background: #1a1a2e; color: #fff; font-family: sans-serif; }\n`
    + `section { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; font-size: 56px; padding: 80px; opacity: 0; }\n`
    + `</style></head><body>\n${cards}</body></html>\n`;
}

export interface HyperframesMotionProviderOptions {
  outDir: string;
  cliCommand?: string;
  secondsPerScene?: number;
  now?: () => number;
}

export function createHyperframesMotionProvider(options: HyperframesMotionProviderOptions): MotionProvider {
  const cliCommand = options.cliCommand ?? resolveHyperframesCli();
  const seconds = options.secondsPerScene ?? 3;
  const now = options.now ?? Date.now;
  return {
    id: HYPERFRAMES_ID,
    label: "HyperFrames (HTML video compositions)",
    generate: async (prompt: string): Promise<MotionResult> => {
      if (!prompt.trim()) return { ok: false, reason: "Say what the video should show." };
      const status = hyperframesStatus(cliCommand);
      if (!status.available) return { ok: false, reason: status.reason };
      if (!resolveFfmpegPath().path) return { ok: false, reason: "ffmpeg was not found on this machine, so no local video can be rendered." };
      const scenes = scenesFor(prompt);
      if (!scenes.length) return { ok: false, reason: "Say what the video should show." };
      mkdirSync(options.outDir, { recursive: true });
      const projectDir = mkdtempSync(join(tmpdir(), "sanremes-hyperframes-"));
      try {
        const spec = buildHyperframesProject({ kind: "title-cards", lines: scenes, secondsPerScene: seconds }, now);
        writeHyperframesProject(projectDir, spec);
        const outFile = join(options.outDir, spec.outFileName);
        await execFileInGroupAsync(cliCommand, spec.renderArgs(projectDir, outFile), { timeout: RENDER_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 });
        return { ok: true, file: outFile };
      } catch (error) {
        const detail = error instanceof Error ? error.message : "the render failed.";
        return { ok: false, reason: `HyperFrames could not render the video: ${detail.slice(-500)}` };
      } finally {
        rmSync(projectDir, { recursive: true, force: true });
      }
    },
  };
}
