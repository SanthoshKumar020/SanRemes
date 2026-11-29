// Image generation: one engine interface with three backends, picked by
// hardware. The shipped engine is stable-diffusion.cpp (a native binary on
// the machine); the CPU-first preset follows FastSD CPU's published recipe
// (distilled 1-step models, 512x512); Diffusers is the Python sidecar
// for machines with a real GPU. No backend is a hard dependency: a missing
// binary, runtime or model is reported in plain words, never papered over,
// and auto mode falls back to the next available backend.
import { join } from "node:path";

import { createDiffusersImageProvider } from "./diffusers.ts";
import { createFastSdCpuImageProvider } from "./fastsdcpu.ts";
import { createSdcppImageProvider } from "./sdcpp.ts";
import { detectHardware, type HardwareInfo } from "./hardware.ts";
import { findImageModel, defaultModelFor, type ImageModelKind } from "./models.ts";
import type { ImageEngineId, ImageSettings } from "./config.ts";
import { defaultDataDir } from "../data-dir.ts";

export type { ImageEngineId } from "./config.ts";

export interface ImageOptions {
  prompt: string;
  negativePrompt?: string;
  width: number;
  height: number;
  steps: number;
  seed: number;
  cfgScale: number;
  modelId: string;
  kind: ImageModelKind;
  outFile?: string;
  engine?: ImageEngineId | "auto";
  signal?: AbortSignal;
}

export type ImageResult =
  | { ok: true; file: string; engine: ImageEngineId; model: string; ms: number; width: number; height: number; steps: number; seed: number }
  | { ok: false; reason: string; engine?: ImageEngineId };

export interface ImageBackendStatus {
  available: boolean;
  reason: string;
}

export interface ImageBackend {
  id: ImageEngineId;
  label: string;
  status(): ImageBackendStatus;
  generate(options: ImageOptions): Promise<ImageResult>;
}

export const MAX_PROMPT_CHARS = 2000;
export const MIN_IMAGE_SIZE = 256;
export const MAX_IMAGE_SIZE = 1024;
export const MAX_STEPS = 50;

function clampSize(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  const rounded = Math.max(MIN_IMAGE_SIZE, Math.min(MAX_IMAGE_SIZE, Math.floor(value)));
  return Math.round(rounded / 64) * 64;
}

/** Clamp and fill in a generation request; refuse a GPU-only model on a CPU-only machine. */
export function normalizeImageOptions(
  raw: Partial<ImageOptions> & { prompt: string },
  hardware: HardwareInfo,
): { ok: true; options: ImageOptions } | { ok: false; reason: string } {
  const prompt = raw.prompt.trim();
  if (!prompt) return { ok: false, reason: "Say what the image should show." };
  if (prompt.length > MAX_PROMPT_CHARS) return { ok: false, reason: `The prompt is ${prompt.length} characters; keep it under ${MAX_PROMPT_CHARS}.` };
  const model = raw.modelId ? findImageModel(raw.modelId) : undefined;
  if (raw.modelId && !model) return { ok: false, reason: `There is no image model called "${raw.modelId}".` };
  const resolved = model ?? defaultModelFor(hardware);
  if (resolved.gpuOnly && !hardware.gpu.present) {
    return { ok: false, reason: `${resolved.label} needs a GPU, and this machine has none. Use a CPU model such as SDXS-512 or LCM DreamShaper instead.` };
  }
  const width = clampSize(raw.width, resolved.width);
  const height = clampSize(raw.height, resolved.height);
  const steps = raw.steps === undefined || !Number.isFinite(raw.steps)
    ? resolved.steps
    : Math.max(1, Math.min(MAX_STEPS, Math.floor(raw.steps)));
  const seed = raw.seed === undefined || !Number.isFinite(raw.seed) ? 42 : Math.floor(raw.seed);
  const defaultCfg = resolved.kind === "turbo" ? 0 : resolved.kind === "sd15" || resolved.kind === "sdxl" ? 7 : 1;
  const cfgScale = raw.cfgScale === undefined || !Number.isFinite(raw.cfgScale) ? defaultCfg : Math.max(0, Math.min(20, raw.cfgScale));
  return {
    ok: true,
    options: {
      prompt,
      negativePrompt: raw.negativePrompt?.trim() || undefined,
      width,
      height,
      steps,
      seed,
      cfgScale,
      modelId: resolved.id,
      kind: resolved.kind,
      engine: raw.engine ?? "auto",
      signal: raw.signal,
    },
  };
}

/** Engine priority for automatic selection: the GPU backend first when the
 * machine has one, otherwise the shipped native engine, then the CPU preset. */
export function enginePriority(hardware: HardwareInfo): ImageEngineId[] {
  return hardware.gpu.present ? ["diffusers", "sdcpp", "fastsd-cpu"] : ["sdcpp", "fastsd-cpu", "diffusers"];
}

export interface CreateImageBackendsOptions {
  dataDir?: string;
  modelDir?: string;
  settings?: ImageSettings;
  hardware?: HardwareInfo;
  env?: NodeJS.ProcessEnv;
}

export function resolveImageModelDir(dataDir: string, settings?: ImageSettings): string {
  if (settings?.modelDir?.trim()) return settings.modelDir.trim();
  return join(dataDir, "image", "models");
}

export function createImageBackends(options: CreateImageBackendsOptions = {}): Record<ImageEngineId, ImageBackend> {
  const dataDir = options.dataDir ?? defaultDataDir(options.env ?? process.env);
  const modelDir = options.modelDir ?? resolveImageModelDir(dataDir, options.settings);
  const outDir = join(dataDir, "image");
  const hardware = options.hardware;
  const sdcpp = createSdcppImageProvider({ outDir, modelDir, binary: options.settings?.sdcppPath || undefined, env: options.env });
  const fastsd = createFastSdCpuImageProvider({ outDir, modelDir, binary: options.settings?.sdcppPath || undefined, hardware, env: options.env });
  const diffusers = createDiffusersImageProvider({ outDir, modelDir, python: options.settings?.pythonPath || undefined, hardware });
  return { sdcpp, "fastsd-cpu": fastsd, diffusers };
}

export interface ImageStatus {
  hardware: { cpus: number; totalRamGb: number; gpu: string | null; avx2: boolean | null };
  engines: Record<ImageEngineId, { label: string; available: boolean; reason: string }>;
  selected: ImageEngineId | null;
  modelDir: string;
}

/** What the admin surface reports: the hardware, each engine's readiness, and the engine auto mode would pick. */
export function imageStatus(
  backends: Record<ImageEngineId, ImageBackend>,
  hardware: HardwareInfo,
  modelDir: string,
  override?: ImageEngineId | "auto",
): ImageStatus {
  const engines = {} as ImageStatus["engines"];
  for (const id of ["sdcpp", "fastsd-cpu", "diffusers"] as const) {
    const status = backends[id].status();
    engines[id] = { label: backends[id].label, available: status.available, reason: status.reason };
  }
  const selected = override && override !== "auto"
    ? (engines[override].available ? override : null)
    : enginePriority(hardware).find((id) => engines[id].available) ?? null;
  return {
    hardware: {
      cpus: hardware.cpus,
      totalRamGb: Math.round(hardware.totalRamBytes / (1024 ** 3) * 10) / 10,
      gpu: hardware.gpu.present ? (hardware.gpu.name ?? "NVIDIA GPU") : null,
      avx2: hardware.avx2,
    },
    engines,
    selected,
    modelDir,
  };
}

/** The one call path: an explicit engine is tried alone and its reason is
 * reported as-is; auto mode walks the priority order and takes the first
 * backend that is both available and generates. */
export async function generateImage(
  raw: Partial<ImageOptions> & { prompt: string },
  backends: Record<ImageEngineId, ImageBackend>,
  hardware: HardwareInfo = detectHardware(),
): Promise<ImageResult> {
  const normalized = normalizeImageOptions(raw, hardware);
  if (!normalized.ok) return { ok: false, reason: normalized.reason };
  const options = normalized.options;
  if (options.engine && options.engine !== "auto") {
    return backends[options.engine].generate(options);
  }
  const order = enginePriority(hardware);
  let lastReason = "No image engine is available on this machine.";
  for (const id of order) {
    const backend = backends[id];
    const status = backend.status();
    if (!status.available) {
      lastReason = status.reason;
      continue;
    }
    const result = await backend.generate(options);
    if (result.ok) return result;
    lastReason = result.reason;
  }
  return { ok: false, reason: lastReason };
}
