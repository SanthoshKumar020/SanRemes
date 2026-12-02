import { describe, expect, it } from "vitest";

import type { Screenshot } from "./cdp/screencast.ts";
import { decodePng, downscaleShot, encodePng, modelShotScale, prepareModelShot, ScreenshotDiffer, SCREENSHOT_DELTA_THRESHOLD } from "./screenshot-prep.ts";

function solid(width: number, height: number, r: number, g: number, b: number): Buffer {
  const rgba = Buffer.alloc(width * height * 4);
  for (let at = 0; at < rgba.length; at += 4) {
    rgba[at] = r;
    rgba[at + 1] = g;
    rgba[at + 2] = b;
    rgba[at + 3] = 255;
  }
  return encodePng({ width, height, rgba });
}

function shot(data: Buffer, width: number, height: number, format: Screenshot["format"] = "png"): Screenshot {
  return { data, format, width, height, scale: 1, region: { width, height } };
}

describe("modelShotScale", () => {
  it("fits a 1080p viewport into 1280x720 and leaves a small shot alone", () => {
    expect(modelShotScale(1920, 1080, false)).toBeCloseTo(1280 / 1920, 10);
    expect(modelShotScale(1280, 720, false)).toBe(1);
    expect(modelShotScale(800, 600, false)).toBe(1);
  });

  it("caps only a whole page's width, so its text stays legible", () => {
    expect(modelShotScale(1280, 4000, true)).toBe(1);
    expect(modelShotScale(2560, 4000, true)).toBe(0.5);
  });
});

describe("downscaleShot", () => {
  it("downscales a large PNG and keeps its pixels", () => {
    const scaled = downscaleShot(shot(solid(2560, 1440, 10, 20, 30), 2560, 1440));
    expect(scaled.width).toBe(1280);
    expect(scaled.height).toBe(720);
    expect(scaled.scale).toBeCloseTo(0.5, 10);
    const decoded = decodePng(scaled.data);
    expect(decoded?.width).toBe(1280);
    expect(decoded?.height).toBe(720);
    expect(decoded?.rgba.subarray(0, 3)).toEqual(Buffer.from([10, 20, 30]));
  });

  it("leaves a small PNG and a JPEG untouched", () => {
    const small = shot(solid(800, 600, 1, 2, 3), 800, 600);
    expect(downscaleShot(small)).toBe(small);
    const jpeg = shot(Buffer.from("ffd8ffe0", "hex"), 2560, 1440, "jpeg");
    expect(downscaleShot(jpeg)).toBe(jpeg);
  });

  it("keeps the original bytes when they are not a PNG", () => {
    const broken = shot(Buffer.from("not a png"), 2560, 1440);
    expect(downscaleShot(broken)).toBe(broken);
  });
});

describe("decodePng", () => {
  it("round-trips an encoded frame", () => {
    const decoded = decodePng(solid(3, 2, 200, 100, 50));
    expect(decoded?.width).toBe(3);
    expect(decoded?.height).toBe(2);
    expect(decoded?.rgba).toEqual(Buffer.from([200, 100, 50, 255, 200, 100, 50, 255, 200, 100, 50, 255, 200, 100, 50, 255, 200, 100, 50, 255, 200, 100, 50, 255]));
  });

  it("refuses non-PNG bytes", () => {
    expect(decodePng(Buffer.from("hello"))).toBeNull();
  });
});

describe("ScreenshotDiffer", () => {
  it("sends the first frame, then a delta for an identical one", () => {
    const differ = new ScreenshotDiffer();
    const first = shot(solid(100, 100, 9, 9, 9), 100, 100);
    expect(differ.assess(first).changed).toBe(true);
    const again = differ.assess(shot(solid(100, 100, 9, 9, 9), 100, 100));
    expect(again.changed).toBe(false);
    expect(again.changedFraction).toBe(0);
    expect(again.delta).toContain("unchanged");
  });

  it("stays a delta when fewer than the threshold of sampled pixels move", () => {
    const differ = new ScreenshotDiffer();
    differ.assess(shot(solid(100, 100, 0, 0, 0), 100, 100));
    const rgba = Buffer.alloc(100 * 100 * 4);
    for (let at = 0; at < rgba.length; at += 4) rgba[at + 3] = 255;
    rgba[0] = 255;
    const moved = differ.assess(shot(encodePng({ width: 100, height: 100, rgba }), 100, 100));
    expect(moved.changed).toBe(false);
    expect(moved.changedFraction).toBeLessThanOrEqual(SCREENSHOT_DELTA_THRESHOLD);
    expect(moved.delta).toContain("almost unchanged");
  });

  it("sends a new image when half the screen changes, and when the size changes", () => {
    const differ = new ScreenshotDiffer();
    differ.assess(shot(solid(100, 100, 0, 0, 0), 100, 100));
    const rgba = Buffer.alloc(100 * 100 * 4);
    for (let at = 0; at < rgba.length; at += 4) {
      rgba[at] = at < rgba.length / 2 ? 255 : 0;
      rgba[at + 3] = 255;
    }
    expect(differ.assess(shot(encodePng({ width: 100, height: 100, rgba }), 100, 100)).changed).toBe(true);
    expect(differ.assess(shot(solid(200, 100, 0, 0, 0), 200, 100)).changed).toBe(true);
  });
});

describe("prepareModelShot", () => {
  it("downscales and dedupes through one call", () => {
    const differ = new ScreenshotDiffer();
    const first = prepareModelShot(shot(solid(2560, 1440, 5, 5, 5), 2560, 1440), differ);
    expect("shot" in first && first.shot.width).toBe(1280);
    const second = prepareModelShot(shot(solid(2560, 1440, 5, 5, 5), 2560, 1440), differ);
    expect("delta" in second && second.delta).toContain("unchanged");
  });
});
