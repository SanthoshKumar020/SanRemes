import { describe, expect, it } from "vitest";

import { enginePriority, generateImage, imageStatus, normalizeImageOptions, type ImageBackend } from "./image.ts";
import type { HardwareInfo } from "./hardware.ts";

const GB = 1024 * 1024 * 1024;

function hardware(gpuPresent: boolean): HardwareInfo {
  return { platform: "linux", cpus: 4, totalRamBytes: 7 * GB, gpu: { present: gpuPresent, vramBytes: gpuPresent ? 8 * GB : undefined }, avx2: true };
}

function backend(id: "sdcpp" | "fastsd-cpu" | "diffusers", available: boolean, generate?: ImageBackend["generate"]): ImageBackend {
  return {
    id,
    label: id,
    status: () => ({ available, reason: available ? "" : `${id} is not available.` }),
    generate: generate ?? (async (options) => ({ ok: true as const, file: `/out/${id}.png`, engine: id, model: options.modelId, ms: 10, width: options.width, height: options.height, steps: options.steps, seed: options.seed })),
  };
}

describe("normalizeImageOptions", () => {
  it("refuses an empty prompt", () => {
    expect(normalizeImageOptions({ prompt: "   " }, hardware(false))).toEqual({ ok: false, reason: "Say what the image should show." });
  });

  it("refuses an unknown model id", () => {
    expect(normalizeImageOptions({ prompt: "cat", modelId: "nope" }, hardware(false)).ok).toBe(false);
  });

  it("refuses the GPU model on a CPU-only machine", () => {
    const result = normalizeImageOptions({ prompt: "cat", modelId: "sdxl-base" }, hardware(false));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("needs a GPU");
  });

  it("fills the CPU default model and its steps", () => {
    const result = normalizeImageOptions({ prompt: "cat" }, hardware(false));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.options.modelId).toBe("sdxs-512-gguf");
      expect(result.options.steps).toBe(1);
      expect(result.options.cfgScale).toBe(1);
    }
  });

  it("fills the GPU default model and its steps", () => {
    const result = normalizeImageOptions({ prompt: "cat" }, hardware(true));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.options.modelId).toBe("sdxl-base");
      expect(result.options.steps).toBe(20);
      expect(result.options.cfgScale).toBe(7);
    }
  });

  it("clamps sizes to 64-pixel steps inside 256–1024", () => {
    const result = normalizeImageOptions({ prompt: "cat", width: 300, height: 2000 }, hardware(false));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.options.width).toBe(320);
      expect(result.options.height).toBe(1024);
    }
  });
});

describe("enginePriority", () => {
  it("leads with Diffusers on a GPU machine", () => {
    expect(enginePriority(hardware(true))).toEqual(["diffusers", "sdcpp", "fastsd-cpu"]);
  });

  it("leads with sd.cpp on a CPU-only machine", () => {
    expect(enginePriority(hardware(false))).toEqual(["sdcpp", "fastsd-cpu", "diffusers"]);
  });
});

describe("generateImage", () => {
  it("uses the explicit engine alone", async () => {
    const backends = {
      sdcpp: backend("sdcpp", true),
      "fastsd-cpu": backend("fastsd-cpu", true),
      diffusers: backend("diffusers", false),
    };
    const result = await generateImage({ prompt: "cat", engine: "fastsd-cpu" }, backends, hardware(false));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.engine).toBe("fastsd-cpu");
  });

  it("falls back to the next available engine in auto mode", async () => {
    const backends = {
      sdcpp: backend("sdcpp", false),
      "fastsd-cpu": backend("fastsd-cpu", true),
      diffusers: backend("diffusers", false),
    };
    const result = await generateImage({ prompt: "cat" }, backends, hardware(false));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.engine).toBe("fastsd-cpu");
  });

  it("reports the last reason when nothing is available", async () => {
    const backends = {
      sdcpp: backend("sdcpp", false),
      "fastsd-cpu": backend("fastsd-cpu", false),
      diffusers: backend("diffusers", false),
    };
    const result = await generateImage({ prompt: "cat" }, backends, hardware(false));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("not available");
  });

  it("falls back when the first engine fails to generate", async () => {
    const backends = {
      sdcpp: backend("sdcpp", true, async () => ({ ok: false as const, reason: "sd-cli crashed.", engine: "sdcpp" as const })),
      "fastsd-cpu": backend("fastsd-cpu", true),
      diffusers: backend("diffusers", false),
    };
    const result = await generateImage({ prompt: "cat" }, backends, hardware(false));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.engine).toBe("fastsd-cpu");
  });
});

describe("imageStatus", () => {
  it("selects the first available engine in priority order", () => {
    const backends = {
      sdcpp: backend("sdcpp", true),
      "fastsd-cpu": backend("fastsd-cpu", true),
      diffusers: backend("diffusers", false),
    };
    const status = imageStatus(backends, hardware(false), "/data/image/models");
    expect(status.selected).toBe("sdcpp");
    expect(status.hardware.totalRamGb).toBe(7);
    expect(status.hardware.gpu).toBeNull();
    expect(status.engines.diffusers.available).toBe(false);
  });

  it("honours an explicit override when it is available", () => {
    const backends = {
      sdcpp: backend("sdcpp", true),
      "fastsd-cpu": backend("fastsd-cpu", true),
      diffusers: backend("diffusers", false),
    };
    expect(imageStatus(backends, hardware(false), "/models", "fastsd-cpu").selected).toBe("fastsd-cpu");
    expect(imageStatus(backends, hardware(false), "/models", "diffusers").selected).toBeNull();
  });
});
