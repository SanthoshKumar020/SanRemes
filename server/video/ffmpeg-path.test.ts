import { describe, expect, it } from "vitest";

import { resolveFfmpegPath } from "./ffmpeg-path.ts";

describe("resolveFfmpegPath", () => {
  it("prefers the env path when it answers -version", () => {
    const resolution = resolveFfmpegPath(
      { SANREMES_FFMPEG_PATH: "/opt/ffmpeg/bin/ffmpeg" },
      (command) => command === "/opt/ffmpeg/bin/ffmpeg",
    );
    expect(resolution).toEqual({ path: "/opt/ffmpeg/bin/ffmpeg", source: "env" });
  });

  it("falls back to PATH when the env path does not answer", () => {
    const resolution = resolveFfmpegPath(
      { SANREMES_FFMPEG_PATH: "/no/such/ffmpeg" },
      (command) => command === "ffmpeg",
    );
    expect(resolution).toEqual({ path: "ffmpeg", source: "path" });
  });

  it("uses ffmpeg on PATH when no env path is set", () => {
    const resolution = resolveFfmpegPath({}, (command) => command === "ffmpeg");
    expect(resolution).toEqual({ path: "ffmpeg", source: "path" });
  });

  it("reports missing when nothing answers", () => {
    const resolution = resolveFfmpegPath({}, () => false);
    expect(resolution).toEqual({ path: null, source: "missing" });
  });

  it("ignores a blank env path", () => {
    const resolution = resolveFfmpegPath(
      { SANREMES_FFMPEG_PATH: "   " },
      (command) => command === "ffmpeg",
    );
    expect(resolution).toEqual({ path: "ffmpeg", source: "path" });
  });
});
