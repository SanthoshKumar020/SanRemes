import { describe, expect, it } from "vitest";

import {
  EXPORT_PRESETS,
  burnCaptionsArgs,
  cutArgs,
  escapeFilterPath,
  exportArgs,
  loudnessNormalizeArgs,
  reframeVerticalArgs,
  trimArgs,
} from "./ffmpeg-ops.ts";

describe("cutArgs", () => {
  it("cuts a stretch with stream copy and no re-encode", () => {
    expect(cutArgs("in.mp4", "out.mp4", 10, 25)).toEqual([
      "-hide_banner", "-loglevel", "error", "-y", "-ss", "10", "-to", "25", "-i", "in.mp4", "-c", "copy", "out.mp4",
    ]);
    const open = cutArgs("in.mp4", "out.mp4", 5);
    expect(open).not.toContain("-to");
    expect(open).toContain("copy");
  });

  it("rejects a negative start and an end before the start", () => {
    expect(() => cutArgs("in.mp4", "out.mp4", -1)).toThrow(RangeError);
    expect(() => cutArgs("in.mp4", "out.mp4", 10, 10)).toThrow(RangeError);
  });
});

describe("trimArgs", () => {
  it("re-encodes the kept stretch", () => {
    const args = trimArgs("in.mp4", "out.mp4", 2, 8);
    expect(args).toContain("libx264");
    expect(args).toContain("aac");
    expect(args).toContain("out.mp4");
  });
});

describe("reframeVerticalArgs", () => {
  it("fills a 1080x1920 frame and fast-starts the mp4", () => {
    const args = reframeVerticalArgs("in.mp4", "out.mp4");
    expect(args.join(" ")).toContain("scale=1080:1920");
    expect(args.join(" ")).toContain("crop=1080:1920");
    expect(args).toContain("+faststart");
  });
});

describe("loudnessNormalizeArgs", () => {
  it("normalizes to -14 LUFS by default and keeps the picture untouched", () => {
    const args = loudnessNormalizeArgs("in.mp4", "out.mp4");
    expect(args.join(" ")).toContain("loudnorm=I=-14:TP=-1.5:LRA=11");
    expect(args).toContain("copy");
  });

  it("rejects a target at or above zero LUFS", () => {
    expect(() => loudnessNormalizeArgs("in.mp4", "out.mp4", 0)).toThrow(RangeError);
  });
});

describe("burnCaptionsArgs", () => {
  it("burns the SRT with the subtitles filter and escapes the path", () => {
    const args = burnCaptionsArgs("in.mp4", "C:\\subs\\caps.srt", "out.mp4");
    expect(args.join(" ")).toContain("subtitles=");
    expect(args.join(" ")).toContain("caps.srt");
    expect(escapeFilterPath("C:\\subs\\caps.srt")).toBe("C\\:\\\\subs\\\\caps.srt");
  });
});

describe("exportArgs", () => {
  it("exports every platform as vertical 1080x1920 with matched loudness", () => {
    for (const platform of Object.keys(EXPORT_PRESETS) as (keyof typeof EXPORT_PRESETS)[]) {
      const args = exportArgs(platform, "in.mp4", "out.mp4");
      expect(args.join(" ")).toContain("scale=1080:1920");
      expect(args.join(" ")).toContain("loudnorm=I=-14");
      expect(args).toContain("libx264");
      expect(args).toContain("aac");
    }
  });

  it("records each platform's longest accepted length", () => {
    expect(EXPORT_PRESETS["youtube-shorts"].maxDurationSeconds).toBe(180);
    expect(EXPORT_PRESETS["instagram-reels"].maxDurationSeconds).toBe(90);
    expect(EXPORT_PRESETS.tiktok.maxDurationSeconds).toBe(600);
  });

  it("rejects an unknown platform", () => {
    expect(() => exportArgs("vimeo" as never, "in.mp4", "out.mp4")).toThrow(RangeError);
  });
});
