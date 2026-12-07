// What the machine can run: CPU count, RAM, and whether an NVIDIA GPU is
// present with how much VRAM. Only NVIDIA is probed (nvidia-smi); an AMD or
// Intel GPU reads as absent, and the doc says so. AVX2 is read from the OS
// where the OS exposes it; on Windows it is unknown and the sd.cpp probe is
// the real check.
import { spawnSync } from "node:child_process";
import { cpus, totalmem } from "node:os";
import { readFileSync } from "node:fs";

export interface GpuInfo {
  present: boolean;
  name?: string;
  vramBytes?: number | null;
}

export interface HardwareInfo {
  platform: NodeJS.Platform;
  cpus: number;
  totalRamBytes: number;
  gpu: GpuInfo;
  avx2: boolean | null;
}

export type NvsmProbe = (command: string, args: readonly string[]) => { status: number | null; stdout: string };

function defaultNvsmiProbe(command: string, args: readonly string[]): { status: number | null; stdout: string } {
  try {
    const result = spawnSync(command, [...args], { timeout: 10_000, encoding: "utf8", windowsHide: true });
    return { status: result.status, stdout: typeof result.stdout === "string" ? result.stdout : "" };
  } catch {
    return { status: null, stdout: "" };
  }
}

export type SysctlProbe = (args: readonly string[]) => { status: number | null; stdout: string };

function defaultSysctlProbe(args: readonly string[]): { status: number | null; stdout: string } {
  try {
    const result = spawnSync("sysctl", [...args], { timeout: 10_000, encoding: "utf8", windowsHide: true });
    return { status: result.status, stdout: typeof result.stdout === "string" ? result.stdout : "" };
  } catch {
    return { status: null, stdout: "" };
  }
}

export interface DetectHardwareDeps {
  platform?: NodeJS.Platform;
  cpuCount?: () => number;
  totalRam?: () => number;
  readCpuinfo?: () => string | null;
  nvsmi?: NvsmProbe;
  sysctl?: SysctlProbe;
}

/** Parse one `nvidia-smi --query-gpu=name,memory.total --format=csv,noheader` line. */
export function parseNvsmiLine(line: string): GpuInfo {
  const parts = line.split(",").map((part) => part.trim());
  const name = parts[0];
  if (!name) return { present: false };
  const vram = parts[1] ? Number.parseInt(parts[1].replace(/[^0-9]/g, ""), 10) : Number.NaN;
  return {
    present: true,
    name,
    vramBytes: Number.isFinite(vram) && vram > 0 ? vram * 1024 * 1024 : null,
  };
}

export function detectGpu(probe: NvsmProbe = defaultNvsmiProbe): GpuInfo {
  const result = probe("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader"]);
  if (result.status !== 0) return { present: false };
  const first = result.stdout.split("\n").map((line) => line.trim()).find(Boolean);
  if (!first) return { present: false };
  return parseNvsmiLine(first);
}

function detectAvx2(platform: NodeJS.Platform, readCpuinfo: () => string | null, sysctl: SysctlProbe): boolean | null {
  if (platform === "linux") {
    const cpuinfo = readCpuinfo();
    if (cpuinfo === null) return null;
    return /(^|\s)avx2(\s|$)/m.test(cpuinfo);
  }
  if (platform === "darwin") {
    const result = sysctl(["-n", "machdep.cpu.features"]);
    if (result.status !== 0) return null;
    return result.stdout.toUpperCase().includes("AVX2");
  }
  return null;
}

export function detectHardware(deps: DetectHardwareDeps = {}): HardwareInfo {
  const platform = deps.platform ?? process.platform;
  const readCpuinfo = deps.readCpuinfo ?? (() => {
    try { return readFileSync("/proc/cpuinfo", "utf8"); } catch { return null; }
  });
  return {
    platform,
    cpus: deps.cpuCount ? deps.cpuCount() : cpus().length,
    totalRamBytes: deps.totalRam ? deps.totalRam() : totalmem(),
    gpu: detectGpu(deps.nvsmi),
    avx2: detectAvx2(platform, readCpuinfo, deps.sysctl ?? defaultSysctlProbe),
  };
}

/** The Diffusers GPU backend needs an NVIDIA card with at least this much VRAM. */
export const DIFFUSERS_MIN_VRAM_BYTES = 8 * 1024 * 1024 * 1024;

/** Whether the machine can run the GPU backend at all. */
export function gpuBackendUsable(hardware: HardwareInfo): { usable: boolean; reason: string } {
  if (!hardware.gpu.present) return { usable: false, reason: "No NVIDIA GPU was found on this machine, so the GPU image backend cannot run." };
  if (hardware.gpu.vramBytes === null || hardware.gpu.vramBytes === undefined) {
    return { usable: false, reason: `An NVIDIA GPU was found (${hardware.gpu.name ?? "unknown model"}) but its VRAM could not be read, so the GPU image backend stays off.` };
  }
  if (hardware.gpu.vramBytes < DIFFUSERS_MIN_VRAM_BYTES) {
    return { usable: false, reason: `The NVIDIA GPU has ${Math.round(hardware.gpu.vramBytes / (1024 * 1024 * 1024))} GB of VRAM, below the 8 GB the GPU image backend needs.` };
  }
  return { usable: true, reason: "" };
}
