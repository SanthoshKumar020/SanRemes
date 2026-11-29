import { describe, expect, it } from "vitest";

import { buildDiffusersArgs, diffusersStatus, resolvePython } from "./diffusers.ts";
import type { ImageOptions } from "./image.ts";

const GB = 1024 * 1024 * 1024;

function hardware(gpuPresent: boolean, vramBytes: number | null = 8 * GB) {
  return { platform: "linux" as const, cpus: 8, totalRamBytes: 16 * GB, gpu: { present: gpuPresent, vramBytes }, avx2: true };
}

describe("resolvePython", () => {
  it("prefers the configured path, then the env var, then python3", () => {
    expect(resolvePython("/usr/bin/python3.11", {})).toBe("/usr/bin/python3.11");
    expect(resolvePython(undefined, { SANREMES_IMAGE_PYTHON: "python3.12" })).toBe("python3.12");
    expect(resolvePython(undefined, {})).toBe("python3");
  });
});

describe("diffusersStatus", () => {
  const okProbe = () => ({ status: 0 as const, stdout: "" });

  it("refuses without a GPU", () => {
    const status = diffusersStatus("python3", hardware(false), okProbe);
    expect(status.available).toBe(false);
    expect(status.reason).toContain("No NVIDIA GPU");
  });

  it("refuses below 8 GB of VRAM", () => {
    const status = diffusersStatus("python3", hardware(true, 6 * GB), okProbe);
    expect(status.available).toBe(false);
    expect(status.reason).toContain("8 GB");
  });

  it("refuses when Python is missing", () => {
    const status = diffusersStatus("python3", hardware(true), () => ({ status: null, stdout: "" }));
    expect(status.available).toBe(false);
    expect(status.reason).toContain("Python was not found");
  });

  it("refuses when torch or diffusers cannot be imported", () => {
    let calls = 0;
    const probe = () => ({ status: calls++ === 0 ? 0 : 1, stdout: "" });
    const status = diffusersStatus("python3", hardware(true), probe);
    expect(status.available).toBe(false);
    expect(status.reason).toContain("torch or diffusers");
  });

  it("reports available with a GPU and the imports", () => {
    expect(diffusersStatus("python3", hardware(true), okProbe).available).toBe(true);
  });
});

describe("buildDiffusersArgs", () => {
  it("builds the runner argv", () => {
    const options: ImageOptions & { outFile: string } = {
      prompt: "a red bicycle",
      negativePrompt: "blurry",
      width: 1024,
      height: 1024,
      steps: 20,
      seed: 42,
      cfgScale: 7,
      modelId: "sdxl-base",
      kind: "sdxl",
      outFile: "/out/c.png",
    };
    expect(buildDiffusersArgs("/run/diffusers-run.py", "stabilityai/stable-diffusion-xl-base-1.0", options)).toEqual([
      "/run/diffusers-run.py",
      "--model", "stabilityai/stable-diffusion-xl-base-1.0",
      "--kind", "sdxl",
      "--prompt", "a red bicycle",
      "--steps", "20",
      "--width", "1024",
      "--height", "1024",
      "--seed", "42",
      "--guidance", "7",
      "--output", "/out/c.png",
      "--negative-prompt", "blurry",
    ]);
  });
});
