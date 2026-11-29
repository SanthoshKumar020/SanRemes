// The stable-diffusion.cpp backend: the shipped image engine. It drives the
// sd-cli binary as a subprocess — no Python, no torch, no bundled weights.
// The binary is never bundled with the app and never installed by this code:
// it comes from the project's releases, or from a path the person sets, and
// when it is absent generate() says so and says where to get it. The model
// file must already be in the model dir (downloaded with the person's yes);
// a missing model is reported, never fetched silently.
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import { execFileInGroupAsync } from "../group-exec.ts";
import { detectHardware, type HardwareInfo } from "./hardware.ts";
import type { ImageBackend, ImageOptions, ImageResult } from "./image.ts";
import { findImageModel, resolveModelPath } from "./models.ts";

export const SDCPP_ID = "sdcpp";
export const SDCPP_RELEASES_URL = "https://github.com/leejet/stable-diffusion.cpp/releases";
export const SDCPP_NOT_INSTALLED =
  `stable-diffusion.cpp is not installed on this machine, so no image can be generated. Download a prebuilt sd-cli binary from ${SDCPP_RELEASES_URL} (or build it from source), put it on PATH, and try again.`;
export const DEFAULT_SDCPP_TIMEOUT_MS = 30 * 60 * 1000;

export function sdcppBinaryName(platform: NodeJS.Platform = process.platform): string {
  return platform === "win32" ? "sd-cli.exe" : "sd-cli";
}

export type BinaryProbe = (command: string, args: readonly string[]) => { status: number | null; stdout: string };

function defaultBinaryProbe(command: string, args: readonly string[]): { status: number | null; stdout: string } {
  try {
    const result = spawnSync(command, [...args], { timeout: 10_000, encoding: "utf8", windowsHide: true });
    return { status: result.status, stdout: typeof result.stdout === "string" ? result.stdout : "" };
  } catch {
    return { status: null, stdout: "" };
  }
}

/** Where the sd-cli binary is: a configured path, an environment override, or PATH. */
export function findSdcppBinary(configPath?: string, env: NodeJS.ProcessEnv = process.env, probe: BinaryProbe = defaultBinaryProbe): string | null {
  if (configPath?.trim() && existsSync(configPath.trim())) return configPath.trim();
  if (env.SANREMES_SDCPP?.trim() && existsSync(env.SANREMES_SDCPP.trim())) return env.SANREMES_SDCPP.trim();
  const name = sdcppBinaryName();
  const lookup = process.platform === "win32" ? "where" : "which";
  const result = probe(lookup, [name]);
  if (result.status === 0 && result.stdout.trim()) return name;
  return null;
}

export function sdcppStatus(binary: string | null, probe: BinaryProbe = defaultBinaryProbe): { available: boolean; reason: string } {
  if (!binary) return { available: false, reason: SDCPP_NOT_INSTALLED };
  const result = probe(binary, ["--help"]);
  if (result.status !== 0) return { available: false, reason: `The sd-cli binary at ${binary} did not answer --help, so it cannot be used. Reinstall it from ${SDCPP_RELEASES_URL}.` };
  return { available: true, reason: "" };
}

/** The sd-cli argv for one generation: model, prompt, size, steps, seed, guidance, output. Flags verified against
 * sd-cli --help of release master-1031-c6dfa9d. --taesd is deliberately NOT passed: it takes a path to a standalone
 * TAESD file, and the SDXS single-file GGUF already bundles its tiny decoder. */
export function buildSdcppArgs(
  modelPath: string,
  options: ImageOptions & { outFile: string },
  threads: number,
): string[] {
  const args: string[] = [
    "--model", modelPath,
    "--prompt", options.prompt,
    "--steps", String(options.steps),
    "--width", String(options.width),
    "--height", String(options.height),
    "--seed", String(options.seed),
    "--cfg-scale", String(options.cfgScale),
    "--threads", String(Math.max(1, threads)),
    "--output", options.outFile,
  ];
  if (options.negativePrompt?.trim()) args.push("--negative-prompt", options.negativePrompt);
  if (options.kind === "sdxs") args.push("--sampling-method", "euler");
  if (options.kind === "lcm") args.push("--sampling-method", "lcm");
  return args;
}

export interface SdcppImageProviderOptions {
  outDir: string;
  modelDir: string;
  binary?: string;
  env?: NodeJS.ProcessEnv;
  probe?: BinaryProbe;
  hardware?: HardwareInfo;
  timeoutMs?: number;
  now?: () => number;
}

export function createSdcppImageProvider(options: SdcppImageProviderOptions): ImageBackend {
  const binary = findSdcppBinary(options.binary, options.env, options.probe);
  const timeoutMs = options.timeoutMs ?? DEFAULT_SDCPP_TIMEOUT_MS;
  const now = options.now ?? Date.now;
  return {
    id: SDCPP_ID,
    label: "stable-diffusion.cpp (native)",
    status: () => sdcppStatus(binary, options.probe),
    generate: async (request: ImageOptions): Promise<ImageResult> => {
      const started = Date.now();
      const status = sdcppStatus(binary, options.probe);
      if (!status.available) return { ok: false, reason: status.reason, engine: SDCPP_ID };
      const model = findImageModel(request.modelId)!;
      const modelPath = resolveModelPath(options.modelDir, model);
      if (!existsSync(modelPath)) {
        return { ok: false, reason: `${model.label} is not downloaded yet. Download it from the image settings first — models never download without asking.`, engine: SDCPP_ID };
      }
      const hardware = options.hardware ?? detectHardware();
      mkdirSync(options.outDir, { recursive: true });
      const outFile = join(options.outDir, `sdcpp-${now()}-${randomUUID().slice(0, 8)}.png`);
      const runOptions: ImageOptions & { outFile: string } = { ...request, outFile };
      try {
        await execFileInGroupAsync(binary!, buildSdcppArgs(modelPath, runOptions, hardware.cpus), {
          timeout: timeoutMs,
          maxBuffer: 1024 * 1024,
          signal: request.signal,
        });
        if (!existsSync(outFile)) return { ok: false, reason: "sd-cli finished but wrote no image file.", engine: SDCPP_ID };
        return { ok: true, file: outFile, engine: SDCPP_ID, model: model.id, ms: Date.now() - started, width: request.width, height: request.height, steps: request.steps, seed: request.seed };
      } catch (error) {
        const detail = error instanceof Error ? error.message : "sd-cli failed.";
        return { ok: false, reason: `sd-cli could not generate the image: ${detail.slice(-500)}`, engine: SDCPP_ID };
      }
    },
  };
}
