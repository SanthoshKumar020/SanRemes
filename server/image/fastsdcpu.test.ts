import { describe, expect, it } from "vitest";

import { fastsdCpuFits, fastsdCpuInstalled, fastsdCpuPreset } from "./fastsdcpu.ts";
import type { ImageOptions } from "./image.ts";

const GB = 1024 * 1024 * 1024;

function request(overrides: Partial<ImageOptions> = {}): ImageOptions {
  return {
    prompt: "a red bicycle",
    width: 1024,
    height: 1024,
    steps: 20,
    seed: 7,
    cfgScale: 7,
    modelId: "sd-1-5",
    kind: "sd15",
    ...overrides,
  };
}

describe("fastsdCpuInstalled", () => {
  it("finds fastsdcpu on PATH", () => {
    expect(fastsdCpuInstalled(() => ({ status: 0, stdout: "/usr/bin/fastsdcpu\n" }))).toBe(true);
  });

  it("reports absent when neither name is found", () => {
    expect(fastsdCpuInstalled(() => ({ status: null, stdout: "" }))).toBe(false);
  });
});

describe("fastsdCpuPreset", () => {
  it("forces the 1-step SDXS recipe whatever was asked", () => {
    const preset = fastsdCpuPreset(request());
    expect(preset.modelId).toBe("sdxs-512-gguf");
    expect(preset.kind).toBe("sdxs");
    expect(preset.width).toBe(512);
    expect(preset.height).toBe(512);
    expect(preset.steps).toBe(1);
    expect(preset.cfgScale).toBe(1);
    expect(preset.prompt).toBe("a red bicycle");
    expect(preset.seed).toBe(7);
  });
});

describe("fastsdCpuFits", () => {
  const hardware = (totalRamBytes: number, avx2: boolean | null) => ({
    platform: "linux" as const,
    cpus: 4,
    totalRamBytes,
    gpu: { present: false },
    avx2,
  });

  it("fits a 7 GB laptop with AVX2", () => {
    expect(fastsdCpuFits(hardware(7 * GB, true)).fits).toBe(true);
  });

  it("refuses under 2 GB of RAM", () => {
    expect(fastsdCpuFits(hardware(1 * GB, true)).fits).toBe(false);
  });

  it("refuses a CPU without AVX2", () => {
    expect(fastsdCpuFits(hardware(7 * GB, false)).fits).toBe(false);
  });

  it("accepts unknown AVX2 and lets the engine probe decide", () => {
    expect(fastsdCpuFits(hardware(7 * GB, null)).fits).toBe(true);
  });
});
