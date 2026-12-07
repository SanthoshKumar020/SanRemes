// The FastSD CPU path: FastSD CPU's published CPU recipe — a distilled
// 1-step model (SDXS) at 512x512, guidance 1, all threads — run on the
// stable-diffusion.cpp engine. The SDXS single-file GGUF bundles its tiny
// decoder, so no separate VAE flag is needed. This build does not drive FastSD
// CPU's own Python app: that app is a monolithic Qt/WebUI program, not a
// library, and its OpenVINO integration is too big for one build. What is
// implemented here is its model and quantization choices, which are what
// make CPU generation fast; the doc names the gap plainly. When a real
// FastSD CPU install is found on PATH, the status says so and points at it
// as the fuller CPU experience.
import { spawnSync } from "node:child_process";

import { createSdcppImageProvider, sdcppStatus, findSdcppBinary, type BinaryProbe } from "./sdcpp.ts";
import type { HardwareInfo } from "./hardware.ts";
import type { ImageBackend, ImageOptions, ImageResult } from "./image.ts";
import { findImageModel } from "./models.ts";

export const FASTSD_CPU_ID = "fastsd-cpu";
export const FASTSD_CPU_REPO = "https://github.com/rupeshs/fastsdcpu";
export const FASTSD_CPU_NOT_INSTALLED =
  `FastSD CPU is not installed on this machine. The FastSD recipe still runs through the stable-diffusion.cpp engine below; for the full FastSD CPU app (OpenVINO, Qt GUI, WebUI, REST API) install it from ${FASTSD_CPU_REPO}.`;

function defaultProbe(command: string, args: readonly string[]): { status: number | null; stdout: string } {
  try {
    const result = spawnSync(command, [...args], { timeout: 10_000, encoding: "utf8", windowsHide: true });
    return { status: result.status, stdout: typeof result.stdout === "string" ? result.stdout : "" };
  } catch {
    return { status: null, stdout: "" };
  }
}

/** Whether a FastSD CPU install answers on PATH. */
export function fastsdCpuInstalled(probe: BinaryProbe = defaultProbe): boolean {
  const lookup = process.platform === "win32" ? "where" : "which";
  for (const name of ["fastsdcpu", "fastsd-cpu"]) {
    const result = probe(lookup, [name]);
    if (result.status === 0 && result.stdout.trim()) return true;
  }
  return false;
}

/** The FastSD CPU recipe as generation options: the 1-step SDXS model at
 * 512x512, guidance 1, TAESD on. Whatever the caller asked for in size or
 * steps is replaced — speed is the point of this engine. */
export function fastsdCpuPreset(request: ImageOptions): ImageOptions {
  const model = findImageModel("sdxs-512-gguf")!;
  return {
    ...request,
    modelId: model.id,
    kind: model.kind,
    width: 512,
    height: 512,
    steps: 1,
    cfgScale: 1,
  };
}

export interface FastSdCpuImageProviderOptions {
  outDir: string;
  modelDir: string;
  binary?: string;
  env?: NodeJS.ProcessEnv;
  probe?: BinaryProbe;
  hardware?: HardwareInfo;
  timeoutMs?: number;
  now?: () => number;
}

export function createFastSdCpuImageProvider(options: FastSdCpuImageProviderOptions): ImageBackend {
  const binary = findSdcppBinary(options.binary, options.env, options.probe);
  const inner = createSdcppImageProvider(options);
  return {
    id: FASTSD_CPU_ID,
    label: "FastSD CPU recipe (1-step, 512x512)",
    status: () => {
      const engine = sdcppStatus(binary, options.probe);
      if (!engine.available) return engine;
      return { available: true, reason: fastsdCpuInstalled(options.probe) ? "" : FASTSD_CPU_NOT_INSTALLED };
    },
    generate: async (request: ImageOptions): Promise<ImageResult> => {
      const status = sdcppStatus(binary, options.probe);
      if (!status.available) return { ok: false, reason: status.reason, engine: FASTSD_CPU_ID };
      const preset = fastsdCpuPreset(request);
      const result = await inner.generate(preset);
      if (!result.ok) return { ...result, engine: FASTSD_CPU_ID };
      return { ...result, engine: FASTSD_CPU_ID };
    },
  };
}

/** Whether the machine fits the FastSD CPU recipe at all: a CPU with at
 * least 2 GB of free headroom for the LCM/SDXS models. */
export function fastsdCpuFits(hardware: HardwareInfo): { fits: boolean; reason: string } {
  if (hardware.totalRamBytes < 2 * 1024 * 1024 * 1024) {
    return { fits: false, reason: "This machine has under 2 GB of RAM, below what even the smallest distilled models need." };
  }
  if (hardware.avx2 === false) {
    return { fits: false, reason: "This CPU has no AVX2, which the native image engine needs." };
  }
  return { fits: true, reason: "" };
}
