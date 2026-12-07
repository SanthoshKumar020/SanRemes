import { describe, expect, it } from "vitest";

import { detectGpu, detectHardware, gpuBackendUsable, parseNvsmiLine } from "./hardware.ts";

const GB = 1024 * 1024 * 1024;

describe("parseNvsmiLine", () => {
  it("reads name and VRAM from a csv line", () => {
    expect(parseNvsmiLine("NVIDIA GeForce RTX 4060, 8188 MiB")).toEqual({
      present: true,
      name: "NVIDIA GeForce RTX 4060",
      vramBytes: 8188 * 1024 * 1024,
    });
  });

  it("reports absent for an empty line", () => {
    expect(parseNvsmiLine("")).toEqual({ present: false });
  });

  it("keeps the GPU when VRAM cannot be parsed", () => {
    expect(parseNvsmiLine("NVIDIA Tesla T4, N/A")).toEqual({ present: true, name: "NVIDIA Tesla T4", vramBytes: null });
  });
});

describe("detectGpu", () => {
  it("returns absent when nvidia-smi is missing", () => {
    expect(detectGpu(() => ({ status: null, stdout: "" }))).toEqual({ present: false });
  });

  it("returns absent when nvidia-smi exits non-zero", () => {
    expect(detectGpu(() => ({ status: 1, stdout: "" }))).toEqual({ present: false });
  });
});

describe("detectHardware", () => {
  const base = {
    cpuCount: () => 4,
    totalRam: () => 7 * GB,
    nvsmi: () => ({ status: 0 as const, stdout: "NVIDIA GeForce RTX 4060, 8188 MiB\n" }),
    readCpuinfo: () => "flags : fpu avx2 sse4_1\n",
    sysctl: () => ({ status: 0 as const, stdout: "" }),
  };

  it("reads CPU, RAM, GPU and AVX2 on Linux", () => {
    const hardware = detectHardware({ ...base, platform: "linux" });
    expect(hardware.cpus).toBe(4);
    expect(hardware.totalRamBytes).toBe(7 * GB);
    expect(hardware.gpu.present).toBe(true);
    expect(hardware.gpu.vramBytes).toBe(8188 * 1024 * 1024);
    expect(hardware.avx2).toBe(true);
  });

  it("reports AVX2 unknown on Windows", () => {
    expect(detectHardware({ ...base, platform: "win32" }).avx2).toBeNull();
  });

  it("reports AVX2 absent when the flag is missing", () => {
    expect(detectHardware({ ...base, readCpuinfo: () => "flags : fpu sse4_1\n" }).avx2).toBe(false);
  });
});

describe("gpuBackendUsable", () => {
  const hardware = (vramBytes: number | null | undefined, present = true) => ({
    platform: "linux" as const,
    cpus: 4,
    totalRamBytes: 16 * GB,
    gpu: { present, vramBytes },
    avx2: true,
  });

  it("accepts 8 GB or more", () => {
    expect(gpuBackendUsable(hardware(8 * GB)).usable).toBe(true);
  });

  it("refuses below 8 GB", () => {
    const result = gpuBackendUsable(hardware(6 * GB));
    expect(result.usable).toBe(false);
    expect(result.reason).toContain("8 GB");
  });

  it("refuses when no GPU is present", () => {
    expect(gpuBackendUsable(hardware(undefined, false)).usable).toBe(false);
  });

  it("refuses when VRAM cannot be read", () => {
    expect(gpuBackendUsable(hardware(null)).usable).toBe(false);
  });
});
