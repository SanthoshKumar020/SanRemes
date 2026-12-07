import { createHash } from "node:crypto";
import { deflateSync, inflateSync } from "node:zlib";

import type { Screenshot } from "./cdp/screencast.ts";

/** The largest picture the model is sent: a viewport shot fits 1280x720, a whole page keeps its width. */
export const MODEL_SHOT_LIMITS = { maxWidth: 1280, maxHeight: 720 } as const;
/** How much of a sampled frame may differ before it counts as a new screen. */
export const SCREENSHOT_DELTA_THRESHOLD = 0.02;
/** A channel must move by more than this (of 255) for its pixel to count as changed. */
const PIXEL_TOLERANCE = 12;
/** Pixels compared per frame, so a large screen costs the same as a small one. */
const MAX_SAMPLED_PIXELS = 4096;

interface PngImage {
  width: number;
  height: number;
  rgba: Buffer;
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export function encodePng(image: PngImage): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(image.width, 0);
  header.writeUInt32BE(image.height, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.alloc((image.width * 4 + 1) * image.height);
  for (let y = 0; y < image.height; y += 1) {
    raw[y * (image.width * 4 + 1)] = 0;
    image.rgba.copy(raw, y * (image.width * 4 + 1) + 1, y * image.width * 4, (y + 1) * image.width * 4);
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Decodes an 8-bit non-interlaced PNG; null for anything else, so callers keep the original bytes. */
export function decodePng(data: Buffer): PngImage | null {
  try {
    if (data.length < 8 || !data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return null;
    let offset = 8;
    let width = 0;
    let height = 0;
    let colorType = 0;
    const idat: Buffer[] = [];
    while (offset + 8 <= data.length) {
      const length = data.readUInt32BE(offset);
      const type = data.toString("ascii", offset + 4, offset + 8);
      const chunk = data.subarray(offset + 8, offset + 8 + length);
      if (type === "IHDR") {
        width = chunk.readUInt32BE(0);
        height = chunk.readUInt32BE(4);
        if (chunk[8] !== 8 || chunk[12] !== 0) return null;
        colorType = chunk[9];
        if (![0, 2, 4, 6].includes(colorType)) return null;
      } else if (type === "IDAT") {
        idat.push(chunk);
      } else if (type === "IEND") {
        break;
      }
      offset += 12 + length;
    }
    if (!width || !height || !idat.length) return null;
    const channels = colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 4 ? 2 : 4;
    const stride = width * channels;
    const raw = inflateSync(Buffer.concat(idat));
    if (raw.length !== (stride + 1) * height) return null;
    const rgba = Buffer.alloc(width * height * 4);
    let previous = Buffer.alloc(stride);
    for (let y = 0; y < height; y += 1) {
      const filter = raw[y * (stride + 1)];
      const row = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
      for (let x = 0; x < stride; x += 1) {
        const left = x >= channels ? row[x - channels]! : 0;
        const up = previous[x]!;
        const upLeft = x >= channels ? previous[x - channels]! : 0;
        if (filter === 1) row[x] = (row[x]! + left) & 0xff;
        else if (filter === 2) row[x] = (row[x]! + up) & 0xff;
        else if (filter === 3) row[x] = (row[x]! + ((left + up) >> 1)) & 0xff;
        else if (filter === 4) row[x] = (row[x]! + paeth(left, up, upLeft)) & 0xff;
        else if (filter !== 0) return null;
      }
      previous = row;
      for (let x = 0; x < width; x += 1) {
        const at = (y * width + x) * 4;
        if (colorType === 0) {
          rgba[at] = row[x]!;
          rgba[at + 1] = row[x]!;
          rgba[at + 2] = row[x]!;
          rgba[at + 3] = 255;
        } else if (colorType === 2) {
          rgba[at] = row[x * 3]!;
          rgba[at + 1] = row[x * 3 + 1]!;
          rgba[at + 2] = row[x * 3 + 2]!;
          rgba[at + 3] = 255;
        } else if (colorType === 4) {
          rgba[at] = row[x * 2]!;
          rgba[at + 1] = row[x * 2]!;
          rgba[at + 2] = row[x * 2]!;
          rgba[at + 3] = row[x * 2 + 1]!;
        } else {
          rgba[at] = row[x * 4]!;
          rgba[at + 1] = row[x * 4 + 1]!;
          rgba[at + 2] = row[x * 4 + 2]!;
          rgba[at + 3] = row[x * 4 + 3]!;
        }
      }
    }
    return { width, height, rgba };
  } catch {
    return null;
  }
}

/** The scale that fits a shot inside the model's limits: a whole page keeps its height, a viewport does not. */
export function modelShotScale(width: number, height: number, fullPage: boolean): number {
  const fit = fullPage
    ? Math.min(1, MODEL_SHOT_LIMITS.maxWidth / Math.max(1, width))
    : Math.min(1, MODEL_SHOT_LIMITS.maxWidth / Math.max(1, width), MODEL_SHOT_LIMITS.maxHeight / Math.max(1, height));
  return fit >= 1 ? 1 : fit;
}

/** A shot downscaled to the model's limits; anything undecodable or already small comes back untouched. */
export function downscaleShot(shot: Screenshot, fullPage = false): Screenshot {
  if (shot.format !== "png") return shot;
  const scale = modelShotScale(shot.width, shot.height, fullPage);
  if (scale === 1) return shot;
  const image = decodePng(shot.data);
  if (!image) return shot;
  const width = Math.max(1, Math.round(shot.width * scale));
  const height = Math.max(1, Math.round(shot.height * scale));
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.floor((y * image.height) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * image.height) / height));
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.floor((x * image.width) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * image.width) / width));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let n = 0;
      for (let sy = y0; sy < y1; sy += 1) {
        for (let sx = x0; sx < x1; sx += 1) {
          const at = (sy * image.width + sx) * 4;
          r += image.rgba[at]!;
          g += image.rgba[at + 1]!;
          b += image.rgba[at + 2]!;
          a += image.rgba[at + 3]!;
          n += 1;
        }
      }
      const at = (y * width + x) * 4;
      rgba[at] = Math.round(r / n);
      rgba[at + 1] = Math.round(g / n);
      rgba[at + 2] = Math.round(b / n);
      rgba[at + 3] = Math.round(a / n);
    }
  }
  return {
    ...shot,
    data: encodePng({ width, height, rgba }),
    width,
    height,
    scale: shot.scale * scale,
  };
}

export interface FrameAssessment {
  changed: boolean;
  changedFraction: number;
  delta: string | null;
}

/** Compares model-bound frames: an identical or near-identical screen becomes a short text delta instead of an image. */
export class ScreenshotDiffer {
  #previous: { hash: string; width: number; height: number; decodedWidth: number; decodedHeight: number; rgba: Buffer } | null = null;

  assess(shot: Screenshot): FrameAssessment {
    const hash = createHash("sha256").update(shot.data).digest("hex");
    const previous = this.#previous;
    if (previous && previous.hash === hash && previous.width === shot.width && previous.height === shot.height) {
      return { changed: false, changedFraction: 0, delta: "The screen is unchanged since the last screenshot. No new image is attached; act on the last screenshot." };
    }
    const image = shot.format === "png" ? decodePng(shot.data) : null;
    if (!previous || !image || previous.width !== shot.width || previous.height !== shot.height || previous.decodedWidth !== image.width || previous.decodedHeight !== image.height || !previous.rgba) {
      if (image) this.#previous = { hash, width: shot.width, height: shot.height, decodedWidth: image.width, decodedHeight: image.height, rgba: image.rgba };
      return { changed: true, changedFraction: 1, delta: null };
    }
    const total = image.width * image.height;
    const stride = Math.max(1, Math.floor(Math.sqrt(total / MAX_SAMPLED_PIXELS)));
    let sampled = 0;
    let changed = 0;
    for (let y = 0; y < image.height; y += stride) {
      for (let x = 0; x < image.width; x += stride) {
        const at = (y * image.width + x) * 4;
        sampled += 1;
        if (
          Math.abs(image.rgba[at]! - previous.rgba[at]!) > PIXEL_TOLERANCE ||
          Math.abs(image.rgba[at + 1]! - previous.rgba[at + 1]!) > PIXEL_TOLERANCE ||
          Math.abs(image.rgba[at + 2]! - previous.rgba[at + 2]!) > PIXEL_TOLERANCE
        ) changed += 1;
      }
    }
    const changedFraction = sampled ? changed / sampled : 0;
    this.#previous = { hash, width: shot.width, height: shot.height, decodedWidth: image.width, decodedHeight: image.height, rgba: image.rgba };
    if (changedFraction <= SCREENSHOT_DELTA_THRESHOLD) {
      return {
        changed: false,
        changedFraction,
        delta: `The screen is almost unchanged since the last screenshot (${(changedFraction * 100).toFixed(1)}% of sampled pixels differ). No new image is attached; act on the last screenshot.`,
      };
    }
    return { changed: true, changedFraction, delta: null };
  }
}

/** A captured shot ready for the model: downscaled, or a text delta when the screen barely moved. */
export function prepareModelShot(shot: Screenshot, differ: ScreenshotDiffer, fullPage = false): { shot: Screenshot } | { delta: string } {
  const scaled = downscaleShot(shot, fullPage);
  const assessed = differ.assess(scaled);
  return assessed.changed || !assessed.delta ? { shot: scaled } : { delta: assessed.delta };
}
