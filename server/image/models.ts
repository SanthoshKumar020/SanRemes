// The default image models: every entry was checked against huggingface.co on
// 2026-11-29 (repo exists, file exists, licence read from the model card).
// Only permissively licensed checkpoints are defaults: OpenRAIL / OpenRAIL++-M
// and the Stability AI Community Licence (commercial use under $1M annual
// revenue — the licence is named on the entry, never hidden). No FLUX.1 [dev],
// SD 3.5, Sana, DeepFloyd IF or Qwen-Image 2.1: non-commercial, gated or
// research-only. No weights are bundled; a model downloads only when the
// caller passes consent, and only over HTTPS from the repo below.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export type ImageModelKind = "sdxs" | "lcm" | "turbo" | "sd15" | "sdxl";
export type ImageModelFormat = "gguf" | "safetensors";

export interface ImageModel {
  id: string;
  label: string;
  repo: string;
  file: string;
  format: ImageModelFormat;
  kind: ImageModelKind;
  licence: string;
  steps: number;
  width: number;
  height: number;
  gpuOnly: boolean;
  /** Verified sha256 of the file, when one was checked at build time; a download that does not match is deleted. */
  sha256?: string;
  /** Why this model is a default, in one line. */
  note: string;
}

export const DEFAULT_IMAGE_MODELS: readonly ImageModel[] = [
  {
    id: "sdxs-512-gguf",
    label: "SDXS-512 (GGUF Q8)",
    repo: "concedo/sdxs-512-tinySDdistilled-GGUF",
    file: "sdxs-512-tinySDdistilled_Q8_0.gguf",
    format: "gguf",
    kind: "sdxs",
    licence: "CreativeML OpenRAIL++-M",
    steps: 1,
    width: 512,
    height: 512,
    gpuOnly: false,
    sha256: "409ab23582ee074c6b9d5395784fc0741b0599fb9d138686c69087c71678eb6a",
    note: "One step, 512x512, the CPU default: the fastest path on a machine with no GPU.",
  },
  {
    id: "sdxs-512-dreamshaper",
    label: "SDXS-512 DreamShaper",
    repo: "IDKiro/SDXS-512-DreamShaper",
    file: "SDXS-512-DreamShaper.safetensors",
    format: "safetensors",
    kind: "sdxs",
    licence: "CreativeML OpenRAIL++-M",
    steps: 1,
    width: 512,
    height: 512,
    gpuOnly: false,
    note: "One step, 512x512, the safetensors form of SDXS for the Diffusers CPU path.",
  },
  {
    id: "lcm-dreamshaper-v7",
    label: "LCM DreamShaper v7",
    repo: "SimianLuo/LCM_Dreamshaper_v7",
    file: "LCM_Dreamshaper_v7_4k.safetensors",
    format: "safetensors",
    kind: "lcm",
    licence: "CreativeML OpenRAIL-M",
    steps: 4,
    width: 512,
    height: 512,
    gpuOnly: false,
    note: "Four steps, 512x512: the quality step up from SDXS on a CPU-only machine.",
  },
  {
    id: "sd-turbo",
    label: "SD-Turbo",
    repo: "stabilityai/sd-turbo",
    file: "sd_turbo.safetensors",
    format: "safetensors",
    kind: "turbo",
    licence: "Stability AI Community Licence (commercial use under $1M annual revenue)",
    steps: 1,
    width: 512,
    height: 512,
    gpuOnly: false,
    note: "One step, 512x512, the other distilled default; guidance must stay at zero.",
  },
  {
    id: "sd-1-5",
    label: "Stable Diffusion 1.5",
    repo: "runwayml/stable-diffusion-v1-5",
    file: "v1-5-pruned-emaonly.safetensors",
    format: "safetensors",
    kind: "sd15",
    licence: "CreativeML OpenRAIL-M",
    steps: 20,
    width: 512,
    height: 512,
    gpuOnly: false,
    note: "Twenty steps, 512x512: full quality on CPU is minutes per image; use it only when time does not matter.",
  },
  {
    id: "sdxl-base",
    label: "Stable Diffusion XL base",
    repo: "stabilityai/stable-diffusion-xl-base-1.0",
    file: "sd_xl_base_1.0.safetensors",
    format: "safetensors",
    kind: "sdxl",
    licence: "CreativeML OpenRAIL++-M",
    steps: 20,
    width: 1024,
    height: 1024,
    gpuOnly: true,
    note: "Twenty steps, 1024x1024: the GPU default, never offered on a CPU-only machine.",
  },
];

export function findImageModel(id: string): ImageModel | undefined {
  return DEFAULT_IMAGE_MODELS.find((model) => model.id === id);
}

export function defaultModelFor(hardware: { gpu: { present: boolean; vramBytes?: number | null } }): ImageModel {
  return hardware.gpu.present ? findImageModel("sdxl-base")! : findImageModel("sdxs-512-gguf")!;
}

export function modelDownloadUrl(model: ImageModel): string {
  return `https://huggingface.co/${model.repo}/resolve/main/${model.file}`;
}

async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

export function resolveModelPath(modelDir: string, model: ImageModel): string {
  return join(modelDir, model.file);
}

export type ImageModelDownload =
  | { ok: true; path: string; bytes: number; already: boolean }
  | { ok: false; reason: string };

export interface DownloadImageModelOptions {
  fetchImpl?: typeof fetch;
}

/** Download one registry model into the model dir. The caller must already
 * have the person's yes: this function downloads on every call and never
 * asks. A partial download is removed, never left as a model. */
export async function downloadImageModel(
  model: ImageModel,
  modelDir: string,
  options: DownloadImageModelOptions = {},
): Promise<ImageModelDownload> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const path = resolveModelPath(modelDir, model);
  if (existsSync(path)) return { ok: true, path, bytes: statSync(path).size, already: true };
  mkdirSync(modelDir, { recursive: true });
  const tmpPath = `${path}.${process.pid}.part`;
  try {
    const response = await fetchImpl(modelDownloadUrl(model), { redirect: "follow" });
    if (!response.ok || !response.body) {
      return { ok: false, reason: `Hugging Face answered ${response.status} for ${model.repo}, so ${model.label} could not be downloaded.` };
    }
    const stream = Readable.fromWeb(response.body as never);
    await pipeline(stream, createWriteStream(tmpPath));
    const bytes = statSync(tmpPath).size;
    if (bytes === 0) {
      rmSync(tmpPath, { force: true });
      return { ok: false, reason: `Hugging Face sent an empty file for ${model.label}.` };
    }
    if (model.sha256) {
      const actual = await sha256File(tmpPath);
      if (actual !== model.sha256) {
        rmSync(tmpPath, { force: true });
        return { ok: false, reason: `The download of ${model.label} did not match its known checksum, so it was deleted. Try again.` };
      }
    }
    renameSync(tmpPath, path);
    return { ok: true, path, bytes, already: false };
  } catch (error) {
    try { unlinkSync(tmpPath); } catch {}
    const detail = error instanceof Error ? error.message : "the download failed.";
    return { ok: false, reason: `Could not download ${model.label}: ${detail.slice(-300)}` };
  }
}
