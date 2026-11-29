import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { buildSdcppArgs, findSdcppBinary, sdcppBinaryName, sdcppStatus, type BinaryProbe } from "./sdcpp.ts";
import type { ImageOptions } from "./image.ts";

const okProbe: BinaryProbe = () => ({ status: 0, stdout: "sd-cli 1.0\n" });
const failProbe: BinaryProbe = () => ({ status: null, stdout: "" });

function request(overrides: Partial<ImageOptions> = {}): ImageOptions {
  return {
    prompt: "a red bicycle",
    width: 512,
    height: 512,
    steps: 1,
    seed: 42,
    cfgScale: 1,
    modelId: "sdxs-512-gguf",
    kind: "sdxs",
    ...overrides,
  };
}

describe("sdcppBinaryName", () => {
  it("names the Windows binary with .exe", () => {
    expect(sdcppBinaryName("win32")).toBe("sd-cli.exe");
    expect(sdcppBinaryName("linux")).toBe("sd-cli");
  });
});

describe("findSdcppBinary", () => {
  it("returns null when nothing is found", () => {
    expect(findSdcppBinary(undefined, {}, failProbe)).toBeNull();
  });

  it("returns the binary name when it is on PATH", () => {
    expect(findSdcppBinary(undefined, {}, okProbe)).toBe("sd-cli");
  });

  it("prefers a configured path that exists", () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-sdcpp-"));
    const binary = join(dir, "sd-cli");
    writeFileSync(binary, "#!/bin/sh\n");
    expect(findSdcppBinary(binary, {}, failProbe)).toBe(binary);
  });
});

describe("sdcppStatus", () => {
  it("reports not installed without a binary", () => {
    const status = sdcppStatus(null);
    expect(status.available).toBe(false);
    expect(status.reason).toContain("github.com/leejet/stable-diffusion.cpp/releases");
  });

  it("reports available when the binary answers --help", () => {
    expect(sdcppStatus("sd-cli", okProbe).available).toBe(true);
  });

  it("reports unusable when the binary does not answer", () => {
    expect(sdcppStatus("sd-cli", failProbe).available).toBe(false);
  });
});

describe("buildSdcppArgs", () => {
  it("builds the 1-step SDXS argv", () => {
    const args = buildSdcppArgs("/models/sdxs.gguf", { ...request(), outFile: "/out/a.png" }, 4);
    expect(args).toEqual([
      "--model", "/models/sdxs.gguf",
      "--prompt", "a red bicycle",
      "--steps", "1",
      "--width", "512",
      "--height", "512",
      "--seed", "42",
      "--cfg-scale", "1",
      "--threads", "4",
      "--output", "/out/a.png",
      "--sampling-method", "euler",
    ]);
  });

  it("adds the negative prompt and the lcm sampler, and no sampler for full models", () => {
    const args = buildSdcppArgs("/models/sd15.safetensors", {
      ...request(),
      modelId: "sd-1-5",
      kind: "sd15",
      steps: 20,
      cfgScale: 7,
      negativePrompt: "blurry",
      outFile: "/out/b.png",
    }, 8);
    expect(args).toContain("--negative-prompt");
    expect(args).toContain("blurry");
    expect(args).not.toContain("--sampling-method");
    expect(args).not.toContain("--taesd");
    expect(args).toContain("20");
    expect(args).toContain("7");
    const lcmArgs = buildSdcppArgs("/models/lcm.safetensors", {
      ...request(),
      modelId: "lcm-dreamshaper-v7",
      kind: "lcm",
      steps: 4,
      outFile: "/out/c.png",
    }, 4);
    expect(lcmArgs).toContain("lcm");
  });
});
