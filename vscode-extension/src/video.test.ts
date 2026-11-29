/** Video facts: keyframe timing, ffprobe parsing, ffmpeg detection, and the
 * brief the panel sends the bot. */
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import {
  DIRECT_VIDEO_LIMIT_NOTE,
  detectFfmpeg,
  ffmpegFrameArgs,
  ffprobeArgs,
  isVideoFile,
  keyframeTimes,
  parseFfprobeProbe,
  videoBrief,
} from "./video";

describe("isVideoFile", () => {
  test("accepts the containers the server samples, nothing else", () => {
    assert.equal(isVideoFile("demo.mp4"), true);
    assert.equal(isVideoFile("demo.WEBM"), true);
    assert.equal(isVideoFile("demo.mov"), true);
    assert.equal(isVideoFile("demo.mkv"), false);
    assert.equal(isVideoFile("demo.mp3"), false);
  });
});

describe("keyframeTimes", () => {
  test("evenly spaced midpoints, four by default", () => {
    assert.deepEqual(keyframeTimes(120), [15, 45, 75, 105]);
    assert.deepEqual(keyframeTimes(10, 2), [2.5, 7.5]);
    assert.deepEqual(keyframeTimes(0), []);
    assert.deepEqual(keyframeTimes(-5), []);
  });
});

describe("ffprobe", () => {
  test("arguments ask for duration and stream sizes as JSON", () => {
    const args = ffprobeArgs("clip.mp4");
    assert.ok(args.includes("-of"));
    assert.ok(args.includes("json"));
    assert.ok(args.includes("clip.mp4"));
  });
  test("parses duration and the video stream's size", () => {
    const probe = parseFfprobeProbe(
      JSON.stringify({
        format: { duration: "125.5" },
        streams: [
          { codec_type: "audio" },
          { codec_type: "video", width: 1920, height: 1080 },
        ],
      }),
    );
    assert.equal(probe.durationSeconds, 125.5);
    assert.equal(probe.width, 1920);
    assert.equal(probe.height, 1080);
  });
  test("bad JSON and missing fields come back empty, never guessed", () => {
    assert.deepEqual(parseFfprobeProbe("not json"), {});
    assert.deepEqual(parseFfprobeProbe(JSON.stringify({})), {});
  });
  test("frame arguments pull one still at the right second", () => {
    const args = ffmpegFrameArgs("clip.mp4", 45, "frame-1.jpg");
    assert.deepEqual(args.slice(0, 2), ["-ss", "45.00"]);
    assert.ok(args.includes("frame-1.jpg"));
  });
});

describe("detectFfmpeg", () => {
  test("a zero exit means present, anything else means absent", () => {
    assert.equal(detectFfmpeg(() => ({ status: 0 })), true);
    assert.equal(detectFfmpeg(() => ({ status: 1 })), false);
    assert.equal(
      detectFfmpeg(() => {
        throw new Error("ENOENT");
      }),
      false,
    );
  });
});

describe("videoBrief", () => {
  test("names the file, the facts and the frames, and says the bot cannot see them", () => {
    const brief = videoBrief({
      fileName: "setup.mp4",
      relativePath: "sanremes-videos/setup.mp4",
      durationSeconds: 125,
      width: 1920,
      height: 1080,
      frameTimes: [15, 45, 75, 105],
      ffmpegAvailable: true,
    });
    assert.match(brief, /sanremes-videos\/setup\.mp4/);
    assert.match(brief, /2m 5s/);
    assert.match(brief, /1920x1080/);
    assert.match(brief, /you cannot see them/);
    assert.match(brief, /write the document as a Markdown file/);
  });
  test("says when ffmpeg was missing", () => {
    const brief = videoBrief({ fileName: "setup.mp4", relativePath: "setup.mp4", frameTimes: [], ffmpegAvailable: false });
    assert.match(brief, /ffmpeg is not installed/);
  });
  test("the limit note names the missing route", () => {
    assert.match(DIRECT_VIDEO_LIMIT_NOTE, /no video-upload route/);
    assert.match(DIRECT_VIDEO_LIMIT_NOTE, /cannot watch this video/);
  });
});
