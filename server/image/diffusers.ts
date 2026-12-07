// The Diffusers backend: a Python sidecar driven over a local subprocess, for
// machines with a real GPU. It is the GPU path only: without an NVIDIA card
// with at least 8 GB of VRAM it reports unavailable and never starts. The
// runner is server/image/diffusers-run.py, copied beside the bundled server
// by scripts/bundle-server.mjs; nothing here installs Python, torch or
// diffusers, and a missing piece is reported in plain words.
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { execFileInGroupAsync } from "../group-exec.ts";
import { detectHardware, gpuBackendUsable, type HardwareInfo } from "./hardware.ts";
import type { ImageBackend, ImageOptions, ImageResult } from "./image.ts";
import { findImageModel, resolveModelPath } from "./models.ts";

export const DIFFUSERS_ID = "diffusers";
export const DEFAULT_DIFFUSERS_TIMEOUT_MS = 10 * 60 * 1000;

export function defaultRunnerPath(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "diffusers-run.py");
}

export function resolvePython(configPath: string | undefined, env: NodeJS.ProcessEnv = process.env): string {
  if (configPath?.trim()) return configPath.trim();
  if (env.SANREMES_IMAGE_PYTHON?.trim()) return env.SANREMES_IMAGE_PYTHON.trim();
  return process.platform === "win32" ? "python" : "python3";
}

export type PythonProbe = (command: string, args: readonly string[]) => { status: number | null; stdout: string };

export function defaultPythonProbe(command: string, args: readonly string[]): { status: number | null; stdout: string } {
  try {
    const result = spawnSync(command, [...args], { timeout: 30_000, encoding: "utf8", windowsHide: true });
    return { status: result.status, stdout: typeof result.stdout === "string" ? result.stdout : "" };
  } catch {
    return { status: null, stdout: "" };
  }
}

export interface DiffusersStatus {
  available: boolean;
  reason: string;
  python: string;
}

export function diffusersStatus(
  python: string,
  hardware: HardwareInfo = detectHardware(),
  probe: PythonProbe = defaultPythonProbe,
): DiffusersStatus {
  const gpu = gpuBackendUsable(hardware);
  if (!gpu.usable) return { available: false, reason: gpu.reason, python };
  const version = probe(python, ["--version"]);
  if (version.status !== 0) {
    return { available: false, reason: `Python was not found (${python}), so the Diffusers backend cannot run. Install Python 3.10 or newer first.`, python };
  }
  const imports = probe(python, ["-c", "import torch, diffusers"]);
  if (imports.status !== 0) {
    return { available: false, reason: "Python has no torch or diffusers installed, so the Diffusers backend cannot run. Run: pip install torch diffusers transformers accelerate", python };
  }
  return { available: true, reason: "", python };
}

/** The runner's argv after the python executable: model, kind, prompt, size, steps, seed, guidance, output. */
export function buildDiffusersArgs(
  runnerPath: string,
  model: string,
  options: ImageOptions & { outFile: string },
): string[] {
  const args: string[] = [
    runnerPath,
    "--model", model,
    "--kind", options.kind,
    "--prompt", options.prompt,
    "--steps", String(options.steps),
    "--width", String(options.width),
    "--height", String(options.height),
    "--seed", String(options.seed),
    "--guidance", String(options.cfgScale),
    "--output", options.outFile,
  ];
  if (options.negativePrompt?.trim()) args.push("--negative-prompt", options.negativePrompt);
  return args;
}

export interface DiffusersImageProviderOptions {
  outDir: string;
  modelDir: string;
  python?: string;
  runnerPath?: string;
  hardware?: HardwareInfo;
  probe?: PythonProbe;
  timeoutMs?: number;
  now?: () => number;
}

export function createDiffusersImageProvider(options: DiffusersImageProviderOptions): ImageBackend {
  const python = resolvePython(options.python);
  const runnerPath = options.runnerPath ?? defaultRunnerPath();
  const timeoutMs = options.timeoutMs ?? DEFAULT_DIFFUSERS_TIMEOUT_MS;
  const now = options.now ?? Date.now;
  return {
    id: DIFFUSERS_ID,
    label: "Diffusers (Python, GPU)",
    status: () => diffusersStatus(python, options.hardware ?? detectHardware(), options.probe),
    generate: async (request: ImageOptions): Promise<ImageResult> => {
      const started = Date.now();
      const status = diffusersStatus(python, options.hardware ?? detectHardware(), options.probe);
      if (!status.available) return { ok: false, reason: status.reason, engine: DIFFUSERS_ID };
      const model = findImageModel(request.modelId)!;
      const localFile = resolveModelPath(options.modelDir, model);
      const modelArg = existsSync(localFile) ? localFile : model.repo;
      mkdirSync(options.outDir, { recursive: true });
      const outFile = join(options.outDir, `diffusers-${now()}-${randomUUID().slice(0, 8)}.png`);
      const runOptions: ImageOptions & { outFile: string } = { ...request, outFile };
      try {
        const { stdout } = await execFileInGroupAsync(python, buildDiffusersArgs(runnerPath, modelArg, runOptions), {
          timeout: timeoutMs,
          maxBuffer: 1024 * 1024,
          signal: request.signal,
        });
        const parsed = JSON.parse(stdout) as { ok: boolean; file?: string; reason?: string };
        if (!parsed.ok) return { ok: false, reason: parsed.reason ?? "The Diffusers runner failed without saying why.", engine: DIFFUSERS_ID };
        return { ok: true, file: parsed.file ?? outFile, engine: DIFFUSERS_ID, model: model.id, ms: Date.now() - started, width: request.width, height: request.height, steps: request.steps, seed: request.seed };
      } catch (error) {
        const detail = error instanceof Error ? error.message : "the runner failed.";
        return { ok: false, reason: `The Diffusers runner failed: ${detail.slice(-500)}`, engine: DIFFUSERS_ID };
      }
    },
  };
}
