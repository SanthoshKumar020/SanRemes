import { describe, expect, it, vi } from "vitest";

import { DEFAULT_IMAGE_MODELS, defaultModelFor, downloadImageModel, findImageModel, modelDownloadUrl, resolveModelPath } from "./models.ts";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("DEFAULT_IMAGE_MODELS", () => {
  it("has unique ids and Hugging Face resolve URLs", () => {
    const ids = new Set(DEFAULT_IMAGE_MODELS.map((model) => model.id));
    expect(ids.size).toBe(DEFAULT_IMAGE_MODELS.length);
    for (const model of DEFAULT_IMAGE_MODELS) {
      expect(modelDownloadUrl(model)).toBe(`https://huggingface.co/${model.repo}/resolve/main/${model.file}`);
      expect(model.licence).toBeTruthy();
      expect(model.steps).toBeGreaterThan(0);
    }
  });

  it("keeps the GPU model out of the CPU default", () => {
    expect(defaultModelFor({ gpu: { present: false } }).id).toBe("sdxs-512-gguf");
    expect(defaultModelFor({ gpu: { present: true, vramBytes: 8 * 1024 ** 3 } }).id).toBe("sdxl-base");
  });

  it("marks only the XL model GPU-only", () => {
    expect(DEFAULT_IMAGE_MODELS.filter((model) => model.gpuOnly).map((model) => model.id)).toEqual(["sdxl-base"]);
  });

  it("resolves model paths under the model dir", () => {
    const model = findImageModel("sd-turbo")!;
    expect(resolveModelPath("/data/models", model)).toBe(join("/data/models", "sd_turbo.safetensors"));
  });
});

describe("downloadImageModel", () => {
  it("reports an already-downloaded model without fetching", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-image-model-"));
    const model = findImageModel("sd-turbo")!;
    const { writeFileSync } = await import("node:fs");
    writeFileSync(join(dir, model.file), "fake-model");
    const fetchImpl = vi.fn();
    const result = await downloadImageModel(model, dir, { fetchImpl: fetchImpl as never });
    expect(result).toEqual({ ok: true, path: join(dir, model.file), bytes: 10, already: true });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports a failed download in plain words", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-image-model-"));
    const model = findImageModel("sd-turbo")!;
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 404, body: null });
    const result = await downloadImageModel(model, dir, { fetchImpl: fetchImpl as never });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("404");
  });

  it("deletes a download whose checksum does not match", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sanremes-image-model-"));
    const model = findImageModel("sdxs-512-gguf")!;
    const { Readable } = await import("node:stream");
    const body = Readable.toWeb(Readable.from([Buffer.from("not the real model")])) as never;
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200, body });
    const result = await downloadImageModel(model, dir, { fetchImpl: fetchImpl as never });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("checksum");
    expect((await import("node:fs")).existsSync(join(dir, model.file))).toBe(false);
  });

  it("accepts a download whose checksum matches", async () => {
    const { createHash } = await import("node:crypto");
    const content = Buffer.from("a small fake model");
    const model = {
      ...findImageModel("sd-turbo")!,
      sha256: createHash("sha256").update(content).digest("hex"),
    };
    const dir = mkdtempSync(join(tmpdir(), "sanremes-image-model-"));
    const { Readable } = await import("node:stream");
    const body = Readable.toWeb(Readable.from([content])) as never;
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200, body });
    const result = await downloadImageModel(model, dir, { fetchImpl: fetchImpl as never });
    expect(result).toEqual({ ok: true, path: join(dir, model.file), bytes: content.length, already: false });
  });
});
