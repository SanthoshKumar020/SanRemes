// Timeline / edit-decision model: the types, validation and ffmpeg compiler for a
// multi-track edit. Pure functions only: nothing here executes ffmpeg. The model
// mirrors FilmCraft's project crate (Sequence / Track / TrackItem / Transition)
// in shape — clips carry source in/out points and a timeline start, transitions
// sit on clip edges — while time is seconds, as in server/video/ffmpeg-ops.ts,
// and the compiler emits argv for the ffmpeg assembly path server/motion-local.ts
// already uses (per-input filters, then concat or xfade, libx264 / yuv420p).
export type TransitionKind = "cross-dissolve" | "fade-in" | "fade-out";

/** Where a transition sits relative to its cut. Only "center" compiles in v1. */
export type TransitionAlign = "center" | "start" | "end";

export interface TimelineClip {
  id: string;
  /** Media file, as given; the caller keeps it inside the bot's working folder. */
  source: string;
  /** First source second shown. */
  sourceInSeconds: number;
  /** Last source second shown (exclusive); must be after the in-point. Speed is
   * always 1 in v1, so the timeline length is sourceOutSeconds - sourceInSeconds. */
  sourceOutSeconds: number;
  /** Timeline position in seconds. */
  startSeconds: number;
  /** Clip gain in dB, as on FilmCraft's TrackItem. Applied to the clip's audio. */
  gainDb?: number;
  /** False when the clip's source has no audio stream to mix. Defaults to true. */
  hasAudio?: boolean;
  /** Disabled clips are skipped by the compiler. Defaults to true. */
  enabled?: boolean;
}

export interface TimelineTransition {
  id: string;
  kind: TransitionKind;
  durationSeconds: number;
  /** Outgoing clip. Absent for a fade-in. */
  fromClipId?: string;
  /** Incoming clip. Absent for a fade-out. */
  toClipId?: string;
  align?: TransitionAlign;
}

export interface TimelineTrack {
  id: string;
  kind: "video" | "audio";
  name: string;
  clips: TimelineClip[];
  transitions: TimelineTransition[];
  /** Disabled tracks are skipped by the compiler. Defaults to true. */
  enabled?: boolean;
  /** Muted tracks are skipped by the compiler. Defaults to false. */
  muted?: boolean;
}

export interface TimelineMarker {
  id: string;
  name: string;
  timeSeconds: number;
}

/** A sequence: settings plus video and audio tracks, as in FilmCraft's Sequence. */
export interface Timeline {
  name: string;
  width: number;
  height: number;
  fps: number;
  sampleRate?: number;
  videoTracks: TimelineTrack[];
  audioTracks: TimelineTrack[];
  markers?: TimelineMarker[];
}

export interface TimelineValidation {
  errors: string[];
  warnings: string[];
}

export const MAX_FRAME_SIDE = 32768;
export const DEFAULT_SAMPLE_RATE = 48000;

export function clipDurationSeconds(clip: TimelineClip): number {
  return clip.sourceOutSeconds - clip.sourceInSeconds;
}

export function clipEndSeconds(clip: TimelineClip): number {
  return clip.startSeconds + clipDurationSeconds(clip);
}

function isEnabled(clip: TimelineClip): boolean {
  return clip.enabled !== false;
}

function isLive(track: TimelineTrack): boolean {
  return track.enabled !== false && !track.muted;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Checks a timeline without compiling it. Gaps are warnings: they render black
 * on video and silent on audio. Errors are the conditions compileTimeline refuses. */
export function validateTimeline(timeline: Timeline): TimelineValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!timeline.name) errors.push("Timeline needs a name.");
  if (!Number.isInteger(timeline.width) || timeline.width <= 0 || timeline.width > MAX_FRAME_SIDE) {
    errors.push(`Frame width must be a whole number of pixels from 1 to ${MAX_FRAME_SIDE}.`);
  }
  if (!Number.isInteger(timeline.height) || timeline.height <= 0 || timeline.height > MAX_FRAME_SIDE) {
    errors.push(`Frame height must be a whole number of pixels from 1 to ${MAX_FRAME_SIDE}.`);
  }
  if (!isFiniteNumber(timeline.fps) || timeline.fps <= 0 || timeline.fps > 1000) {
    errors.push("Frame rate must be more than zero and at most 1000 fps.");
  }
  if (timeline.sampleRate !== undefined
    && (!Number.isInteger(timeline.sampleRate) || timeline.sampleRate < 1 || timeline.sampleRate > 384000)) {
    errors.push("Sample rate must be a whole number of hertz from 1 to 384000.");
  }

  const trackIds = new Set<string>();
  const clipIds = new Set<string>();
  const transitionIds = new Set<string>();
  const clipById = new Map<string, { clip: TimelineClip; track: TimelineTrack }>();
  for (const track of [...timeline.videoTracks, ...timeline.audioTracks]) {
    if (!track.id) errors.push("Every track needs an id.");
    else if (trackIds.has(track.id)) errors.push(`Duplicate track id: ${track.id}.`);
    else trackIds.add(track.id);
    for (const clip of track.clips) {
      if (!clip.id) errors.push("Every clip needs an id.");
      else if (clipIds.has(clip.id)) errors.push(`Duplicate clip id: ${clip.id}.`);
      else {
        clipIds.add(clip.id);
        clipById.set(clip.id, { clip, track });
      }
      if (!clip.source) errors.push(`Clip ${clip.id || "(no id)"} needs a source file.`);
      if (!isFiniteNumber(clip.sourceInSeconds) || clip.sourceInSeconds < 0) {
        errors.push(`Clip ${clip.id}: source in-point must be zero or more seconds.`);
      }
      if (!isFiniteNumber(clip.sourceOutSeconds) || clip.sourceOutSeconds <= clip.sourceInSeconds) {
        errors.push(`Clip ${clip.id}: source out-point must be more seconds than the in-point.`);
      }
      if (!isFiniteNumber(clip.startSeconds) || clip.startSeconds < 0) {
        errors.push(`Clip ${clip.id}: timeline start must be zero or more seconds.`);
      }
      if (clip.gainDb !== undefined && !isFiniteNumber(clip.gainDb)) {
        errors.push(`Clip ${clip.id}: gain must be a number of dB.`);
      }
    }
    for (const transition of track.transitions) {
      if (!transition.id) errors.push("Every transition needs an id.");
      else if (transitionIds.has(transition.id)) errors.push(`Duplicate transition id: ${transition.id}.`);
      else transitionIds.add(transition.id);
      if (!isFiniteNumber(transition.durationSeconds) || transition.durationSeconds <= 0) {
        errors.push(`Transition ${transition.id}: duration must be more than zero seconds.`);
      }
      if (transition.align !== undefined && !["center", "start", "end"].includes(transition.align)) {
        errors.push(`Transition ${transition.id}: align must be "center", "start" or "end".`);
      }
    }
  }

  for (const marker of timeline.markers ?? []) {
    if (!isFiniteNumber(marker.timeSeconds) || marker.timeSeconds < 0) {
      errors.push(`Marker ${marker.id}: time must be zero or more seconds.`);
    }
  }

  const liveVideoTracks = timeline.videoTracks.filter((track) => isLive(track) && track.clips.some(isEnabled));
  if (liveVideoTracks.length === 0) errors.push("Timeline has no video clips to render.");
  if (liveVideoTracks.length > 1) {
    errors.push("Only one video track compiles in v1; "
      + `tracks ${liveVideoTracks.map((track) => track.id).join(", ")} all carry clips.`);
  }

  for (const track of timeline.videoTracks) {
    const clips = track.clips.filter(isEnabled);
    for (let i = 1; i < clips.length; i += 1) {
      if (clips[i].startSeconds < clips[i - 1].startSeconds) {
        errors.push(`Track ${track.id}: clips are out of order: ${clips[i].id} starts before ${clips[i - 1].id}.`);
      }
      if (clipEndSeconds(clips[i - 1]) > clips[i].startSeconds) {
        errors.push(`Track ${track.id}: clips ${clips[i - 1].id} and ${clips[i].id} overlap.`);
      }
    }
  }

  const primary = liveVideoTracks[0];
  if (primary) {
    const clips = primary.clips.filter(isEnabled);
    for (let i = 0; i < clips.length; i += 1) {
      const gapStart = i === 0 ? 0 : clipEndSeconds(clips[i - 1]);
      if (clips[i].startSeconds > gapStart) {
        const gap = clips[i].startSeconds - gapStart;
        warnings.push(`Track ${primary.id}: ${gap} second gap before clip ${clips[i].id}; it renders black.`);
      }
    }
  }

  for (const track of [...timeline.videoTracks, ...timeline.audioTracks]) {
    if (track.kind === "audio" && track.transitions.length > 0) {
      errors.push(`Track ${track.id}: transitions on audio tracks do not compile in v1.`);
    }
    const edges = new Set<string>();
    for (const transition of track.transitions) {
      const from = transition.fromClipId ? clipById.get(transition.fromClipId) : undefined;
      const to = transition.toClipId ? clipById.get(transition.toClipId) : undefined;
      if (transition.fromClipId && !from) {
        errors.push(`Transition ${transition.id}: outgoing clip ${transition.fromClipId} does not exist.`);
        continue;
      }
      if (transition.toClipId && !to) {
        errors.push(`Transition ${transition.id}: incoming clip ${transition.toClipId} does not exist.`);
        continue;
      }
      if (from && from.track !== track) errors.push(`Transition ${transition.id}: outgoing clip is on another track.`);
      if (to && to.track !== track) errors.push(`Transition ${transition.id}: incoming clip is on another track.`);
      if (from && !isEnabled(from.clip)) errors.push(`Transition ${transition.id}: outgoing clip ${from.clip.id} is disabled.`);
      if (to && !isEnabled(to.clip)) errors.push(`Transition ${transition.id}: incoming clip ${to.clip.id} is disabled.`);
      if (transition.kind === "cross-dissolve" && (!from || !to)) {
        errors.push(`Transition ${transition.id}: a cross-dissolve needs an outgoing and an incoming clip.`);
        continue;
      }
      if (transition.kind === "fade-in" && (from || !to)) {
        errors.push(`Transition ${transition.id}: a fade-in needs only an incoming clip.`);
        continue;
      }
      if (transition.kind === "fade-out" && (!from || to)) {
        errors.push(`Transition ${transition.id}: a fade-out needs only an outgoing clip.`);
        continue;
      }
      const edge = transition.kind === "fade-in" ? `${to!.clip.id}:in` : `${from!.clip.id}:out`;
      if (edges.has(edge)) errors.push(`Transition ${transition.id}: clip edge ${edge} already has a transition.`);
      else edges.add(edge);
      if (transition.kind === "cross-dissolve" && from && to) {
        if (to.clip.startSeconds !== clipEndSeconds(from.clip)) {
          errors.push(`Transition ${transition.id}: clips ${from.clip.id} and ${to.clip.id} must meet at a cut.`);
        }
        const longest = 2 * Math.min(clipDurationSeconds(from.clip), clipDurationSeconds(to.clip));
        if (transition.durationSeconds > longest) {
          errors.push(`Transition ${transition.id}: duration must be at most ${longest} seconds for these clips.`);
        }
        if (transition.durationSeconds / 2 > to.clip.sourceInSeconds) {
          errors.push(`Transition ${transition.id}: clip ${to.clip.id} starts ${to.clip.sourceInSeconds} seconds into its source, `
            + `so it has no ${transition.durationSeconds / 2} second handle before its in-point.`);
        }
        if (transition.align !== undefined && transition.align !== "center") {
          errors.push(`Transition ${transition.id}: only center-aligned cross-dissolves compile in v1.`);
        }
      }
      if (transition.kind === "fade-in" && to && transition.durationSeconds > clipDurationSeconds(to.clip)) {
        errors.push(`Transition ${transition.id}: fade-in is longer than clip ${to.clip.id}.`);
      }
      if (transition.kind === "fade-out" && from && transition.durationSeconds > clipDurationSeconds(from.clip)) {
        errors.push(`Transition ${transition.id}: fade-out is longer than clip ${from.clip.id}.`);
      }
    }
  }

  if (primary) {
    const hasDissolve = primary.transitions.some((t) => t.kind === "cross-dissolve");
    if (hasDissolve) {
      const clips = primary.clips.filter(isEnabled);
      const hasGap = clips.some((clip, i) => clip.startSeconds > (i === 0 ? 0 : clipEndSeconds(clips[i - 1])));
      if (hasGap) errors.push(`Track ${primary.id}: cross-dissolves and gaps cannot mix on one track in v1.`);
    }
  }

  return { errors, warnings };
}

interface PlacedClip {
  clip: TimelineClip;
  inputIndex: number;
  /** Output-timeline position of the stream's first frame. */
  outStartSeconds: number;
  /** Timeline position of the stream's first frame (before handles are applied). */
  streamStartSeconds: number;
  streamInSeconds: number;
  streamDurationSeconds: number;
  label: string;
}

interface PlacedGap {
  inputIndex: number;
  startSeconds: number;
  durationSeconds: number;
  outStartSeconds: number;
  label: string;
}

type PlacedSegment = { kind: "clip"; placed: PlacedClip } | { kind: "gap"; placed: PlacedGap };

function formatSeconds(value: number): string {
  return String(value);
}

function sortedDissolves(track: TimelineTrack): TimelineTransition[] {
  const clips = track.clips.filter(isEnabled);
  return track.transitions
    .filter((t) => t.kind === "cross-dissolve")
    .sort((a, b) => {
      const aCut = clipEndSeconds(clips.find((c) => c.id === a.fromClipId)!);
      const bCut = clipEndSeconds(clips.find((c) => c.id === b.fromClipId)!);
      return aCut - bCut;
    });
}

/** Output-timeline placement for the primary track's clips, with dissolve handles.
 * A centered dissolve of D seconds borrows D/2 of media on each side of its cut,
 * so the incoming clip's stream starts D/2 early and the outgoing clip's stream
 * runs D/2 long; each dissolve shortens the output timeline by D. The source file
 * must run that far past the outgoing clip's out-point; the compiler cannot check
 * that without probing the media. */
function placePrimaryClips(track: TimelineTrack): PlacedSegment[] {
  const clips = track.clips.filter(isEnabled);
  const dissolves = sortedDissolves(track);
  const dissolveIn = new Map(dissolves.map((d) => [d.toClipId!, d]));
  const dissolveOut = new Map(dissolves.map((d) => [d.fromClipId!, d]));
  const segments: PlacedSegment[] = [];
  let inputIndex = 0;
  let outCursor = 0;
  for (let i = 0; i < clips.length; i += 1) {
    const clip = clips[i];
    const gapStart = i === 0 ? 0 : clipEndSeconds(clips[i - 1]);
    if (clip.startSeconds > gapStart) {
      segments.push({
        kind: "gap",
        placed: {
          inputIndex,
          startSeconds: gapStart,
          durationSeconds: clip.startSeconds - gapStart,
          outStartSeconds: outCursor,
          label: `v${inputIndex}`,
        },
      });
      inputIndex += 1;
      outCursor += clip.startSeconds - gapStart;
    }
    const inDissolve = dissolveIn.get(clip.id);
    const outDissolve = dissolveOut.get(clip.id);
    const headHandle = inDissolve ? inDissolve.durationSeconds / 2 : 0;
    const tailHandle = outDissolve ? outDissolve.durationSeconds / 2 : 0;
    if (inDissolve) outCursor -= inDissolve.durationSeconds;
    segments.push({
      kind: "clip",
      placed: {
        clip,
        inputIndex,
        outStartSeconds: outCursor,
        streamStartSeconds: clip.startSeconds - headHandle,
        streamInSeconds: clip.sourceInSeconds - headHandle,
        streamDurationSeconds: clipDurationSeconds(clip) + headHandle + tailHandle,
        label: `v${inputIndex}`,
      },
    });
    inputIndex += 1;
    outCursor += clipDurationSeconds(clip) + headHandle + tailHandle;
  }
  return segments;
}

/** Output-timeline position of a timeline time, through the placed segments. Times
 * past the last segment land after it, at the same offset. */
function outputTime(segments: PlacedSegment[], timeSeconds: number): number {
  for (const segment of segments) {
    const placed = segment.placed;
    const streamStart = segment.kind === "clip" ? segment.placed.streamStartSeconds : segment.placed.startSeconds;
    const streamDuration = segment.kind === "clip" ? segment.placed.streamDurationSeconds : segment.placed.durationSeconds;
    const streamEnd = streamStart + streamDuration;
    if (timeSeconds >= streamStart && timeSeconds < streamEnd) {
      return placed.outStartSeconds + (timeSeconds - streamStart);
    }
  }
  const last = segments[segments.length - 1];
  const lastStreamStart = last.kind === "clip" ? last.placed.streamStartSeconds : last.placed.startSeconds;
  const lastDuration = last.kind === "clip" ? last.placed.streamDurationSeconds : last.placed.durationSeconds;
  return last.placed.outStartSeconds + lastDuration + (timeSeconds - (lastStreamStart + lastDuration));
}

function conformFilter(timeline: Timeline): string {
  return `scale=${timeline.width}:${timeline.height}:force_original_aspect_ratio=increase,`
    + `crop=${timeline.width}:${timeline.height},setsar=1,fps=${timeline.fps}`;
}

function videoFilter(timeline: Timeline, track: TimelineTrack, placed: PlacedClip): string {
  const duration = placed.streamDurationSeconds;
  const parts = ["setpts=PTS-STARTPTS", conformFilter(timeline)];
  for (const transition of track.transitions) {
    if (transition.kind === "fade-in" && transition.toClipId === placed.clip.id) {
      parts.push(`fade=t=in:st=0:d=${formatSeconds(transition.durationSeconds)}`);
    }
    if (transition.kind === "fade-out" && transition.fromClipId === placed.clip.id) {
      const start = duration - transition.durationSeconds;
      parts.push(`fade=t=out:st=${formatSeconds(start)}:d=${formatSeconds(transition.durationSeconds)}`);
    }
  }
  return `[${placed.inputIndex}:v]${parts.join(",")}[${placed.label}]`;
}

/** Output duration in seconds: the last placed segment's end on the output timeline. */
export function timelineDurationSeconds(timeline: Timeline): number {
  const { errors } = validateTimeline(timeline);
  if (errors.length > 0) throw new Error(`Invalid timeline: ${errors.join(" ")}`);
  const track = timeline.videoTracks.filter((t) => isLive(t) && t.clips.some(isEnabled))[0];
  const segments = placePrimaryClips(track);
  const dissolves = sortedDissolves(track);
  const total = segments.reduce((sum, s) => sum
    + (s.kind === "clip" ? s.placed.streamDurationSeconds : s.placed.durationSeconds), 0);
  return total - dissolves.reduce((sum, d) => sum + d.durationSeconds, 0);
}

/** ffmpeg argv rendering the timeline to `output`, in the shape
 * server/motion-local.ts uses: inputs first, one -filter_complex, -map of the
 * filtered streams, libx264 / yuv420p video and aac audio, +faststart.
 * Audio cuts at the midpoint of a cross-dissolve: each side fades over its half
 * of the dissolve, so the mix dips instead of crossfading at constant power.
 * The render is clamped to the video duration with -t, so an audio bed that
 * runs past the last video frame does not stretch the output. */
export function compileTimeline(timeline: Timeline, output: string): string[] {
  const { errors } = validateTimeline(timeline);
  if (errors.length > 0) throw new Error(`Invalid timeline: ${errors.join(" ")}`);
  const sampleRate = timeline.sampleRate ?? DEFAULT_SAMPLE_RATE;
  const track = timeline.videoTracks.filter((t) => isLive(t) && t.clips.some(isEnabled))[0];
  const segments = placePrimaryClips(track);
  const dissolves = sortedDissolves(track);

  const args: string[] = ["-hide_banner", "-loglevel", "error", "-y"];
  const filters: string[] = [];
  for (const segment of segments) {
    if (segment.kind === "gap") {
      args.push("-f", "lavfi", "-t", formatSeconds(segment.placed.durationSeconds),
        "-i", `color=c=black:s=${timeline.width}x${timeline.height}:r=${timeline.fps}`);
      filters.push(`[${segment.placed.inputIndex}:v]setpts=PTS-STARTPTS,${conformFilter(timeline)}[${segment.placed.label}]`);
    } else {
      const placed = segment.placed;
      args.push("-ss", formatSeconds(placed.streamInSeconds), "-t", formatSeconds(placed.streamDurationSeconds),
        "-i", placed.clip.source);
      filters.push(videoFilter(timeline, track, placed));
    }
  }

  interface AudioEntry {
    inputIndex: number;
    clip: TimelineClip;
    track: TimelineTrack;
    outStartSeconds: number;
    streamDurationSeconds: number;
  }
  const audioEntries: AudioEntry[] = [];
  for (const segment of segments) {
    if (segment.kind !== "clip" || segment.placed.clip.hasAudio === false) continue;
    audioEntries.push({
      inputIndex: segment.placed.inputIndex,
      clip: segment.placed.clip,
      track,
      outStartSeconds: segment.placed.outStartSeconds,
      streamDurationSeconds: segment.placed.streamDurationSeconds,
    });
  }
  for (const audioTrack of timeline.audioTracks) {
    if (!isLive(audioTrack)) continue;
    for (const clip of audioTrack.clips.filter(isEnabled)) {
      const inputIndex = segments.length + audioEntries.filter((e) => e.track.kind === "audio").length;
      args.push("-ss", formatSeconds(clip.sourceInSeconds), "-t", formatSeconds(clipDurationSeconds(clip)),
        "-i", clip.source);
      audioEntries.push({
        inputIndex,
        clip,
        track: audioTrack,
        outStartSeconds: outputTime(segments, clip.startSeconds),
        streamDurationSeconds: clipDurationSeconds(clip),
      });
    }
  }

  let videoOut = "vout";
  if (dissolves.length === 0) {
    const labels = segments.map((s) => `[${s.placed.label}]`).join("");
    filters.push(`${labels}concat=n=${segments.length}:v=1:a=0[${videoOut}]`);
  } else {
    const clipSegments = segments.filter((s): s is { kind: "clip"; placed: PlacedClip } => s.kind === "clip");
    let acc = clipSegments[0].placed.streamDurationSeconds;
    let current = clipSegments[0].placed.label;
    for (let i = 0; i < dissolves.length; i += 1) {
      const dissolve = dissolves[i];
      const next = clipSegments.find((s) => s.placed.clip.id === dissolve.toClipId)!;
      const offset = acc - dissolve.durationSeconds;
      const out = i === dissolves.length - 1 ? videoOut : `x${i}`;
      filters.push(`[${current}][${next.placed.label}]xfade=transition=fade:duration=${formatSeconds(dissolve.durationSeconds)}:offset=${formatSeconds(offset)}[${out}]`);
      acc = acc + next.placed.streamDurationSeconds - dissolve.durationSeconds;
      current = out;
    }
  }

  const audioLabels: string[] = [];
  audioEntries.forEach((entry, index) => {
    const parts = ["asetpts=PTS-STARTPTS", `aresample=${sampleRate}`];
    if (entry.clip.gainDb !== undefined && entry.clip.gainDb !== 0) {
      parts.push(`volume=${formatSeconds(entry.clip.gainDb)}dB`);
    }
    for (const transition of entry.track.transitions) {
      if (transition.kind === "fade-in" && transition.toClipId === entry.clip.id) {
        parts.push(`afade=t=in:st=0:d=${formatSeconds(transition.durationSeconds)}`);
      }
      if (transition.kind === "fade-out" && transition.fromClipId === entry.clip.id) {
        const start = entry.streamDurationSeconds - transition.durationSeconds;
        parts.push(`afade=t=out:st=${formatSeconds(start)}:d=${formatSeconds(transition.durationSeconds)}`);
      }
    }
    const inDissolve = dissolves.find((d) => d.toClipId === entry.clip.id);
    if (inDissolve) parts.push(`afade=t=in:st=0:d=${formatSeconds(inDissolve.durationSeconds / 2)}`);
    const outDissolve = dissolves.find((d) => d.fromClipId === entry.clip.id);
    if (outDissolve) {
      const start = entry.streamDurationSeconds - outDissolve.durationSeconds / 2;
      parts.push(`afade=t=out:st=${formatSeconds(start)}:d=${formatSeconds(outDissolve.durationSeconds / 2)}`);
    }
    const delayMs = Math.round(entry.outStartSeconds * 1000);
    parts.push(`adelay=${delayMs}|${delayMs}`);
    const label = `a${index}`;
    filters.push(`[${entry.inputIndex}:a]${parts.join(",")}[${label}]`);
    audioLabels.push(label);
  });
  if (audioLabels.length > 1) {
    filters.push(`${audioLabels.map((label) => `[${label}]`).join("")}amix=inputs=${audioLabels.length}:duration=longest:normalize=0[aout]`);
  }

  args.push("-filter_complex", filters.join(";"));
  args.push("-map", `[${videoOut}]`);
  if (audioLabels.length === 1) args.push("-map", `[${audioLabels[0]}]`);
  else if (audioLabels.length > 1) args.push("-map", "[aout]");
  args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", formatSeconds(timeline.fps));
  if (audioLabels.length > 0) args.push("-c:a", "aac", "-b:a", "128k");
  args.push("-movflags", "+faststart", "-t", formatSeconds(timelineDurationSeconds(timeline)), output);
  return args;
}
