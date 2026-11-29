import { describe, expect, it } from "vitest";

import {
  clipDurationSeconds,
  compileTimeline,
  timelineDurationSeconds,
  validateTimeline,
  type Timeline,
  type TimelineClip,
  type TimelineTrack,
} from "./timeline.ts";

function clip(partial: Partial<TimelineClip> & { id: string }): TimelineClip {
  return {
    source: `${partial.id}.mp4`,
    sourceInSeconds: 0,
    sourceOutSeconds: 10,
    startSeconds: 0,
    ...partial,
  };
}

function track(id: string, clips: TimelineClip[], transitions: TimelineTrack["transitions"] = []): TimelineTrack {
  return { id, kind: "video", name: id, clips, transitions };
}

function timeline(video: TimelineTrack, audio: TimelineTrack[] = []): Timeline {
  return {
    name: "test",
    width: 1280,
    height: 720,
    fps: 24,
    videoTracks: [video],
    audioTracks: audio,
  };
}

describe("validateTimeline", () => {
  it("accepts a two-clip cut with no errors or warnings", () => {
    const result = validateTimeline(timeline(track("v1", [
      clip({ id: "a", sourceOutSeconds: 10, startSeconds: 0, hasAudio: false }),
      clip({ id: "b", sourceInSeconds: 2, sourceOutSeconds: 12, startSeconds: 10, hasAudio: false }),
    ])));
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("rejects overlapping clips on a video track", () => {
    const result = validateTimeline(timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
      clip({ id: "b", startSeconds: 9 }),
    ])));
    expect(result.errors.join(" ")).toContain("overlap");
  });

  it("rejects clips out of order", () => {
    const result = validateTimeline(timeline(track("v1", [
      clip({ id: "a", startSeconds: 10 }),
      clip({ id: "b", sourceOutSeconds: 5, startSeconds: 0 }),
    ])));
    expect(result.errors.join(" ")).toContain("out of order");
  });

  it("warns on a gap and accepts it", () => {
    const result = validateTimeline(timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
      clip({ id: "b", startSeconds: 15 }),
    ])));
    expect(result.errors).toEqual([]);
    expect(result.warnings.join(" ")).toContain("gap");
  });

  it("rejects a cross-dissolve longer than the clips allow", () => {
    const result = validateTimeline(timeline(track("v1", [
      clip({ id: "a", sourceOutSeconds: 4, startSeconds: 0 }),
      clip({ id: "b", sourceInSeconds: 1, sourceOutSeconds: 5, startSeconds: 4 }),
    ], [{ id: "t1", kind: "cross-dissolve", durationSeconds: 10, fromClipId: "a", toClipId: "b" }])));
    expect(result.errors.join(" ")).toContain("at most 8 seconds");
  });

  it("rejects a cross-dissolve when the incoming clip has no handle", () => {
    const result = validateTimeline(timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
      clip({ id: "b", sourceOutSeconds: 10, startSeconds: 10 }),
    ], [{ id: "t1", kind: "cross-dissolve", durationSeconds: 2, fromClipId: "a", toClipId: "b" }])));
    expect(result.errors.join(" ")).toContain("no 1 second handle");
  });

  it("rejects two transitions on one clip edge", () => {
    const result = validateTimeline(timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
      clip({ id: "b", sourceInSeconds: 5, startSeconds: 10 }),
    ], [
      { id: "t1", kind: "fade-out", durationSeconds: 1, fromClipId: "a" },
      { id: "t2", kind: "cross-dissolve", durationSeconds: 2, fromClipId: "a", toClipId: "b" },
    ])));
    expect(result.errors.join(" ")).toContain("already has a transition");
  });

  it("rejects transitions on audio tracks and a second video track", () => {
    const audio: TimelineTrack = {
      id: "a1", kind: "audio", name: "a1",
      clips: [clip({ id: "m", source: "music.mp3", sourceOutSeconds: 30, startSeconds: 0 })],
      transitions: [{ id: "t1", kind: "fade-in", durationSeconds: 1, toClipId: "m" }],
    };
    const result = validateTimeline(timeline(track("v1", [clip({ id: "a", startSeconds: 0 })]), [audio]));
    expect(result.errors.join(" ")).toContain("audio tracks do not compile");
    const twoVideo = validateTimeline({
      ...timeline(track("v1", [clip({ id: "a", startSeconds: 0 })])),
      videoTracks: [
        track("v1", [clip({ id: "a", startSeconds: 0 })]),
        track("v2", [clip({ id: "b", startSeconds: 0 })]),
      ],
    });
    expect(twoVideo.errors.join(" ")).toContain("Only one video track compiles");
  });

  it("rejects a fade longer than its clip and a non-center dissolve", () => {
    const longFade = validateTimeline(timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
    ], [{ id: "t1", kind: "fade-out", durationSeconds: 11, fromClipId: "a" }])));
    expect(longFade.errors.join(" ")).toContain("longer than clip");
    const startAligned = validateTimeline(timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
      clip({ id: "b", sourceInSeconds: 5, startSeconds: 10 }),
    ], [{ id: "t1", kind: "cross-dissolve", durationSeconds: 2, fromClipId: "a", toClipId: "b", align: "start" }])));
    expect(startAligned.errors.join(" ")).toContain("only center-aligned");
  });

  it("rejects gaps mixed with cross-dissolves", () => {
    const result = validateTimeline(timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
      clip({ id: "b", sourceInSeconds: 5, startSeconds: 10 }),
      clip({ id: "c", sourceInSeconds: 5, startSeconds: 25 }),
    ], [{ id: "t1", kind: "cross-dissolve", durationSeconds: 2, fromClipId: "a", toClipId: "b" }])));
    expect(result.errors.join(" ")).toContain("cannot mix");
  });

  it("rejects duplicate ids and a bad frame size", () => {
    const result = validateTimeline({
      ...timeline(track("v1", [
        clip({ id: "a", startSeconds: 0 }),
        clip({ id: "a", startSeconds: 10 }),
      ])),
      width: 0,
    });
    expect(result.errors.join(" ")).toContain("Duplicate clip id");
    expect(result.errors.join(" ")).toContain("Frame width");
  });
});

describe("clipDurationSeconds", () => {
  it("is the out-point minus the in-point", () => {
    expect(clipDurationSeconds(clip({ id: "a", sourceInSeconds: 2, sourceOutSeconds: 7 }))).toBe(5);
  });
});

describe("timelineDurationSeconds", () => {
  it("sums clip lengths, keeps the total through a dissolve, and counts gaps", () => {
    const plain = timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
      clip({ id: "b", sourceInSeconds: 2, sourceOutSeconds: 12, startSeconds: 10 }),
    ]));
    expect(timelineDurationSeconds(plain)).toBe(20);
    const dissolved = timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
      clip({ id: "b", sourceInSeconds: 5, sourceOutSeconds: 15, startSeconds: 10 }),
    ], [{ id: "t1", kind: "cross-dissolve", durationSeconds: 2, fromClipId: "a", toClipId: "b" }]));
    expect(timelineDurationSeconds(dissolved)).toBe(20);
    const gapped = timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
      clip({ id: "b", startSeconds: 15 }),
    ]));
    expect(timelineDurationSeconds(gapped)).toBe(25);
  });

  it("throws on an invalid timeline", () => {
    expect(() => timelineDurationSeconds(timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
      clip({ id: "b", startSeconds: 9 }),
    ])))).toThrow("overlap");
  });
});

describe("compileTimeline", () => {
  it("compiles a two-clip cut to the exact ffmpeg argv", () => {
    const args = compileTimeline(timeline(track("v1", [
      clip({ id: "a", source: "a.mp4", startSeconds: 0, hasAudio: false }),
      clip({ id: "b", source: "b.mp4", sourceInSeconds: 2, sourceOutSeconds: 12, startSeconds: 10, hasAudio: false }),
    ])), "out.mp4");
    expect(args).toEqual([
      "-hide_banner", "-loglevel", "error", "-y",
      "-ss", "0", "-t", "10", "-i", "a.mp4",
      "-ss", "2", "-t", "10", "-i", "b.mp4",
      "-filter_complex",
      "[0:v]setpts=PTS-STARTPTS,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1,fps=24[v0];"
      + "[1:v]setpts=PTS-STARTPTS,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1,fps=24[v1];"
      + "[v0][v1]concat=n=2:v=1:a=0[vout]",
      "-map", "[vout]",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "24",
      "-movflags", "+faststart", "-t", "20", "out.mp4",
    ]);
  });

  it("fills a gap with a black lavfi segment", () => {
    const args = compileTimeline(timeline(track("v1", [
      clip({ id: "a", source: "a.mp4", startSeconds: 0, hasAudio: false }),
      clip({ id: "b", source: "b.mp4", startSeconds: 15, hasAudio: false }),
    ])), "out.mp4");
    const joined = args.join(" ");
    expect(joined).toContain("color=c=black:s=1280x720:r=24");
    expect(joined).toContain("concat=n=3:v=1:a=0[vout]");
  });

  it("compiles a cross-dissolve as an xfade chain with handles", () => {
    const args = compileTimeline(timeline(track("v1", [
      clip({ id: "a", source: "a.mp4", startSeconds: 0, hasAudio: false }),
      clip({ id: "b", source: "b.mp4", sourceInSeconds: 5, sourceOutSeconds: 15, startSeconds: 10, hasAudio: false }),
    ], [{ id: "t1", kind: "cross-dissolve", durationSeconds: 2, fromClipId: "a", toClipId: "b" }])), "out.mp4");
    const joined = args.join(" ");
    expect(joined).toContain("-ss 0 -t 11 -i a.mp4");
    expect(joined).toContain("-ss 4 -t 11 -i b.mp4");
    expect(joined).toContain("[v0][v1]xfade=transition=fade:duration=2:offset=9[vout]");
    expect(joined).not.toContain("concat=");
  });

  it("applies fade transitions and clip gain to video and audio", () => {
    const args = compileTimeline(timeline(track("v1", [
      clip({ id: "a", source: "a.mp4", startSeconds: 0, gainDb: 3 }),
    ], [{ id: "t1", kind: "fade-in", durationSeconds: 1, toClipId: "a" }])), "out.mp4");
    const joined = args.join(" ");
    expect(joined).toContain("fade=t=in:st=0:d=1");
    expect(joined).toContain("afade=t=in:st=0:d=1");
    expect(joined).toContain("volume=3dB");
    expect(joined).toContain("adelay=0|0");
    expect(joined).toContain("-c:a aac");
  });

  it("mixes a music bed under the picture audio", () => {
    const audio: TimelineTrack = {
      id: "a1", kind: "audio", name: "music",
      clips: [clip({ id: "m", source: "music.mp3", sourceOutSeconds: 30, startSeconds: 0 })],
      transitions: [],
    };
    const args = compileTimeline(timeline(track("v1", [
      clip({ id: "a", source: "a.mp4", startSeconds: 0 }),
    ]), [audio]), "out.mp4");
    const joined = args.join(" ");
    expect(joined).toContain("amix=inputs=2:duration=longest:normalize=0[aout]");
    expect(joined).toContain("-map [aout]");
  });

  it("throws on an invalid timeline", () => {
    expect(() => compileTimeline(timeline(track("v1", [
      clip({ id: "a", startSeconds: 0 }),
      clip({ id: "b", startSeconds: 9 }),
    ])), "out.mp4")).toThrow("overlap");
  });
});
