import { describe, expect, it } from "vitest";
import {
  applyEditAction, applyMcpEditAction, createProject, EditHistory, exportProject,
  importProject, MCP_EDIT_TOOLS, projectDuration, projectToAss, projectToTimeline,
  validateProject,
} from "./openreel.ts";
import { ffmpegArgs, timelineDuration } from "./video-pipeline.ts";

function sample() {
  let p = createProject("Reel");
  p = applyEditAction(p, { type: "add_clip", trackId: "v1", clip: { id: "c1", source: "a.mp4", startSec: 0, durationSec: 5 } });
  p = applyEditAction(p, { type: "add_clip", trackId: "v1", clip: { id: "c2", source: "b.mp4", startSec: 4.5, durationSec: 5, trimStartSec: 2, speed: 2, transitionIn: { type: "crossfade", durationSec: 0.5 } } });
  p = applyEditAction(p, { type: "add_clip", trackId: "a1", clip: { id: "m1", source: "song.mp3", startSec: 0, durationSec: 9 } });
  return p;
}

describe("openreel-inspired edit model", () => {
  it("multi-track project validates and flattens to render timeline", () => {
    const p = sample();
    expect(validateProject(p)).toEqual([]);
    expect(projectDuration(p)).toBe(9.5);
    const timeline = projectToTimeline(p);
    expect(timeline.clips).toHaveLength(2);
    expect(timeline.musicFile).toBe("song.mp3");
    expect(timelineDuration(timeline)).toBeCloseTo(9.5);
    const args = ffmpegArgs(timeline, "out.mp4").join(" ");
    expect(args).toContain("xfade=transition=fade");
    expect(args).toContain("sidechaincompress");
    expect(args).toContain("libx264");
  });

  it("rejects overlaps beyond transition and locked tracks", () => {
    const p = sample();
    expect(() => applyEditAction(p, { type: "add_clip", trackId: "v1", clip: { id: "x", source: "x.mp4", startSec: 1, durationSec: 2 } })).toThrow(/overlap/);
    const locked = { ...p, tracks: p.tracks.map((t) => t.id === "v1" ? { ...t, locked: true } : t) };
    expect(() => applyEditAction(locked, { type: "remove_clip", clipId: "c1" })).toThrow(/locked/);
  });

  it("split, trim, move, effects, keyframes, transition actions", () => {
    let p = sample();
    p = applyEditAction(p, { type: "split_clip", clipId: "c1", atSec: 2 });
    expect(p.tracks[0]!.clips.map((c) => c.id)).toContain("c1-b");
    p = applyEditAction(p, { type: "add_effect", clipId: "c2", effect: { type: "sharpen", amount: 0.8 } });
    p = applyEditAction(p, { type: "add_keyframe", clipId: "c2", keyframe: { atSec: 1, property: "scale", value: 1.2, easing: "ease-out" } });
    p = applyEditAction(p, { type: "set_transition", clipId: "c2", transition: { type: "dip-black", durationSec: 0.5 } });
    expect(ffmpegArgs(projectToTimeline(p), "out.mp4").join(" ")).toContain("fadeblack");
  });

  it("text animations and karaoke become ASS", () => {
    let p = sample();
    p = applyEditAction(p, { type: "add_text", clip: { id: "title", text: "Natpu Dhaan Da", startSec: 0, durationSec: 2, textAnimation: "pop" } });
    p = applyEditAction(p, { type: "add_karaoke", clip: { id: "kara", startSec: 2, durationSec: 2, karaoke: [
      { text: "Love-ah?", startSec: 2, endSec: 2.8 }, { text: "Illa da!", startSec: 2.8, endSec: 4 },
    ] } });
    const ass = projectToAss(p);
    expect(ass).toContain("Natpu Dhaan Da");
    expect(ass).toContain("{\\k80}Love-ah?");
    expect(projectToTimeline(p).captionsAss).toContain("Dialogue:");
  });

  it("beat markers, ducking, LUT and export presets", () => {
    let p = sample();
    p = applyEditAction(p, { type: "add_beat_markers", bpm: 120, durationSec: 2 });
    expect(p.markers.map((m) => m.atSec)).toEqual([0, 0.5, 1, 1.5, 2]);
    p = applyEditAction(p, { type: "set_ducking", ducking: { reductionDb: 12 } });
    p = applyEditAction(p, { type: "set_color", color: { lutPreset: "cinematic" } });
    p = applyEditAction(p, { type: "set_export_preset", presetId: "youtube-1080p" });
    expect(p.width).toBe(1920);
    const args = ffmpegArgs(projectToTimeline(p), "out.mp4").join(" ");
    expect(args).toContain("eq=brightness=-0.02:contrast=1.14:saturation=0.88");
    expect(args).toContain("ratio=12");
    expect(() => applyEditAction(p, { type: "set_export_preset", presetId: "nope" })).toThrow(/unknown export preset/);
  });

  it("undo/redo, autosave, export/import and legacy timeline import", () => {
    const history = new EditHistory(sample());
    history.apply({ type: "set_color", color: { lutPreset: "warm" } });
    expect(history.canUndo).toBe(true);
    expect(history.undo().color.lutPreset).toBeUndefined();
    expect(history.redo().color.lutPreset).toBe("warm");
    const restored = EditHistory.fromAutosave(history.autosave());
    expect(restored.current.color.lutPreset).toBe("warm");
    expect(restored.canUndo).toBe(true);
    expect(importProject(exportProject(restored.current)).name).toBe("Reel");
    const legacy = importProject({ clips: [{ source: "a.mp4", startSec: 1, endSec: 4 }], width: 1080, height: 1920, loudnessLufs: -14, musicFile: "m.mp3" });
    expect(legacy.tracks[0]!.clips[0]).toMatchObject({ source: "a.mp4", durationSec: 3, trimStartSec: 1 });
  });

  it("MCP edit tools dispatch only matching actions", () => {
    expect(MCP_EDIT_TOOLS.length).toBeGreaterThanOrEqual(15);
    const history = new EditHistory(sample());
    const next = applyMcpEditAction(history, "edit_set_color", { action: { type: "set_color", color: { lutPreset: "vivid" } } });
    expect(next.color.lutPreset).toBe("vivid");
    expect(() => applyMcpEditAction(history, "edit_set_color", { action: { type: "set_ducking", ducking: {} } })).toThrow(/needs action/);
  });
});
