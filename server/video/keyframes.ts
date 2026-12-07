// Keyframe tracks, easing and ffmpeg expression compilation, ported as
// patterns from EffectCraft (storytold/effectcraft, MIT OR Apache-2.0):
// its keyframe crate models temporal interpolation as linear, Bezier or
// hold, with per-side ease speed/influence, and values as scalar, 2D/3D
// vectors or colour. SanRemes keeps the same three interpolation kinds
// and the same value shapes, but compiles tracks to ffmpeg filter
// expressions instead of rendering them in a Rust compositor. No
// EffectCraft code is copied; the easing maths is the standard cubic
// polynomial / cubic-Bezier family. Pure functions only: nothing here
// runs ffmpeg, it only builds filter strings the Motion path can use.

export type KeyframeEasingName = "linear" | "ease-in" | "ease-out" | "ease-in-out" | "hold";

export type KeyframeEasing =
  | KeyframeEasingName
  | { cubicBezier: readonly [number, number, number, number] };

export interface Keyframe {
  time: number;
  value: number | readonly number[];
  easing?: KeyframeEasing;
}

export interface KeyframeTrack {
  property: string;
  keys: readonly Keyframe[];
}

function isBezier(easing: KeyframeEasing): easing is { cubicBezier: readonly [number, number, number, number] } {
  return typeof easing === "object";
}

function checkFinite(value: number, what: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${what} must be a finite number.`);
}

function checkKey(key: Keyframe): void {
  checkFinite(key.time, "Keyframe time");
  if (key.time < 0) throw new RangeError("Keyframe time must be zero or more seconds.");
  const values = Array.isArray(key.value) ? key.value : [key.value];
  if (values.length === 0) throw new RangeError("Keyframe value must have at least one component.");
  for (const component of values) checkFinite(component, "Keyframe value");
  if (key.easing !== undefined && isBezier(key.easing)) {
    const [x1, , x2] = key.easing.cubicBezier;
    checkFinite(x1, "Cubic-Bezier x1");
    checkFinite(x2, "Cubic-Bezier x2");
    for (const component of key.easing.cubicBezier) checkFinite(component, "Cubic-Bezier control point");
    if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
      throw new RangeError("Cubic-Bezier x control points must be between 0 and 1.");
    }
  }
}

/** A track needs at least one key, times in order, and one value shape throughout. */
export function validateTrack(track: KeyframeTrack): void {
  if (!track.property.trim()) throw new RangeError("Keyframe track needs a property name.");
  if (track.keys.length === 0) throw new RangeError("Keyframe track needs at least one key.");
  let dims = -1;
  let previous = -1;
  for (const key of track.keys) {
    checkKey(key);
    if (key.time <= previous) throw new RangeError("Keyframe times must increase.");
    previous = key.time;
    const keyDims = Array.isArray(key.value) ? key.value.length : 1;
    if (dims === -1) dims = keyDims;
    else if (keyDims !== dims) throw new RangeError("All keys in a track must have the same value shape.");
  }
}

function cubicBezierSample(a1: number, a2: number, t: number): number {
  const u = 1 - t;
  return 3 * u * u * t * a1 + 3 * u * t * t * a2 + t * t * t;
}

function cubicBezierDerivative(a1: number, a2: number, t: number): number {
  const u = 1 - t;
  return 3 * u * u * a1 + 6 * u * t * (a2 - a1) + 3 * t * t * (1 - a2);
}

/** The y of a cubic-Bezier easing curve at x, by Newton iteration with bisection fallback. */
export function cubicBezierY(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const error = cubicBezierSample(x1, x2, t) - x;
    if (Math.abs(error) < 1e-7) break;
    const slope = cubicBezierDerivative(x1, x2, t);
    if (Math.abs(slope) < 1e-6) break;
    t -= error / slope;
  }
  if (t < 0 || t > 1 || !Number.isFinite(t)) {
    let low = 0;
    let high = 1;
    t = x;
    for (let i = 0; i < 20; i++) {
      if (cubicBezierSample(x1, x2, t) < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
  }
  return cubicBezierSample(y1, y2, Math.min(1, Math.max(0, t)));
}

/** Progress 0..1 through a segment for normalised time u, under one easing. */
export function easingFunction(easing: KeyframeEasing = "linear"): (u: number) => number {
  if (easing === "linear" || easing === "hold") return (u) => u;
  if (easing === "ease-in") return (u) => u * u * u;
  if (easing === "ease-out") return (u) => 1 - (1 - u) * (1 - u) * (1 - u);
  if (easing === "ease-in-out") {
    return (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
  }
  const [x1, y1, x2, y2] = easing.cubicBezier;
  return (u) => cubicBezierY(x1, y1, x2, y2, u);
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function interpolateValues(
  from: number | readonly number[],
  to: number | readonly number[],
  u: number,
): number | readonly number[] {
  if (typeof from === "number" && typeof to === "number") return lerp(from, to, u);
  const fromVec = from as readonly number[];
  const toVec = to as readonly number[];
  return fromVec.map((component, i) => lerp(component, toVec[i], u));
}

/** The track's value at `timeSeconds`, clamping outside its first/last key. */
export function sampleTrack(track: KeyframeTrack, timeSeconds: number): number | readonly number[] {
  validateTrack(track);
  checkFinite(timeSeconds, "Sample time");
  const keys = track.keys;
  if (timeSeconds <= keys[0].time) return keys[0].value;
  const last = keys[keys.length - 1];
  if (timeSeconds >= last.time) return last.value;
  for (let i = 0; i < keys.length - 1; i++) {
    const from = keys[i];
    const to = keys[i + 1];
    if (timeSeconds < to.time) {
      if ((from.easing ?? "linear") === "hold") return from.value;
      const u = (timeSeconds - from.time) / (to.time - from.time);
      return interpolateValues(from.value, to.value, easingFunction(from.easing)(u));
    }
  }
  return last.value;
}

/** `sampleTrack` for a scalar track; vector tracks throw. */
export function sampleScalarTrack(track: KeyframeTrack, timeSeconds: number): number {
  const value = sampleTrack(track, timeSeconds);
  if (typeof value !== "number") throw new TypeError(`Track "${track.property}" is not scalar.`);
  return value;
}

function fmt(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toFixed(6)));
}

const BEZIER_SEGMENTS = 16;

function piecewiseLinearExpression(uExpr: string, points: readonly (readonly [number, number])[]): string {
  let expr = fmt(points[points.length - 1][1]);
  for (let i = points.length - 2; i >= 0; i--) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const seg = `${fmt(y0)}+(${fmt(y1)}-${fmt(y0)})*((${uExpr})-${fmt(x0)})/(${fmt(x1)}-${fmt(x0)})`;
    expr = `if(lt(${uExpr},${fmt(x1)}),${seg},${expr})`;
  }
  return expr;
}

/** An ffmpeg expression for eased progress `u`, matching `easingFunction`. */
export function easingExpression(easing: KeyframeEasing, uExpr: string): string {
  const u = `(${uExpr})`;
  if (easing === "linear" || easing === "hold") return u;
  if (easing === "ease-in") return `pow(${u},3)`;
  if (easing === "ease-out") return `(1-pow(1-${u},3))`;
  if (easing === "ease-in-out") return `if(lt(${u},0.5),4*pow(${u},3),1-pow(-2*${u}+2,3)/2)`;
  const [x1, y1, x2, y2] = easing.cubicBezier;
  const points: [number, number][] = [];
  for (let i = 0; i <= BEZIER_SEGMENTS; i++) {
    const x = i / BEZIER_SEGMENTS;
    points.push([x, cubicBezierY(x1, y1, x2, y2, x)]);
  }
  return piecewiseLinearExpression(uExpr, points);
}

/** An ffmpeg expression evaluating a scalar track at time variable
 * `timeVariable`. The variable differs per filter: `t` for scale, rotate
 * and overlay, `T` for geq, `time` for zoompan. */
export function trackExpression(track: KeyframeTrack, timeVariable = "t"): string {
  validateTrack(track);
  const keys = track.keys;
  const first = keys[0];
  if (typeof first.value !== "number") throw new TypeError(`Track "${track.property}" is not scalar; compile one component at a time.`);
  if (keys.length === 1) return fmt(first.value);
  const last = keys[keys.length - 1] as { value: number };
  let expr = fmt(last.value as number);
  for (let i = keys.length - 2; i >= 0; i--) {
    const from = keys[i];
    const to = keys[i + 1];
    const fromValue = from.value as number;
    const toValue = to.value as number;
    const uExpr = `((${timeVariable})-${fmt(from.time)})/(${fmt(to.time)}-${fmt(from.time)})`;
    const seg = (from.easing ?? "linear") === "hold"
      ? fmt(fromValue)
      : `${fmt(fromValue)}+(${fmt(toValue)}-${fmt(fromValue)})*(${easingExpression(from.easing ?? "linear", uExpr)})`;
    expr = `if(lt(${timeVariable},${fmt(to.time)}),${seg},${expr})`;
  }
  return `if(lt(${timeVariable},${fmt(first.time)}),${fmt(first.value as number)},${expr})`;
}

/** Animate opacity 0..1. ffmpeg's colorchannelmixer takes no time variable,
 * so this uses geq's per-pixel alpha (0..255) with T as the time in seconds. */
export function opacityFilter(track: KeyframeTrack): string {
  return `format=rgba,geq=lum_expr='lum(X,Y)':a='255*(${trackExpression(track, "T")})'`;
}

/** Animate a scale factor around 1: even output dimensions, evaluated per frame. */
export function scaleFilter(track: KeyframeTrack): string {
  const expr = trackExpression(track);
  return `scale=eval=frame:w='trunc(iw*(${expr})/2)*2':h='trunc(ih*(${expr})/2)*2'`;
}

/** Ken Burns zoom on a still: `zoompan` with the track as its zoom factor. */
export function zoompanFilter(track: KeyframeTrack, width: number, height: number): string {
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new RangeError("Zoompan output width and height must be positive integers.");
  }
  return `zoompan=z='${trackExpression(track, "time")}':d=1:s=${width}x${height}`;
}

/** Animate rotation in degrees: compiled to radians for ffmpeg's `rotate`. */
export function rotateFilter(track: KeyframeTrack): string {
  return `rotate='(${trackExpression(track)})*PI/180'`;
}

/** `x='…':y='…'` options for an `overlay` filter, from two position tracks. */
export function overlayPositionOptions(trackX: KeyframeTrack, trackY: KeyframeTrack): string {
  return `x='${trackExpression(trackX)}':y='${trackExpression(trackY)}'`;
}

/** Fade in from the start and out to the end of a clip of `durationSeconds`. */
export function fadeInOutFilter(durationSeconds: number, fadeSeconds = 0.5): string {
  checkFinite(durationSeconds, "Clip duration");
  checkFinite(fadeSeconds, "Fade duration");
  if (durationSeconds <= 0) throw new RangeError("Clip duration must be more than zero seconds.");
  if (fadeSeconds <= 0 || fadeSeconds * 2 > durationSeconds) {
    throw new RangeError("Fade duration must be positive and fit twice inside the clip.");
  }
  return `fade=t=in:st=0:d=${fmt(fadeSeconds)},fade=t=out:st=${fmt(durationSeconds - fadeSeconds)}:d=${fmt(fadeSeconds)}`;
}

export type TransitionKind =
  | "cut"
  | "fade"
  | "crossfade"
  | "dissolve"
  | "slide-left"
  | "slide-right"
  | "slide-up"
  | "slide-down"
  | "wipe-left"
  | "wipe-right"
  | "wipe-up"
  | "wipe-down";

export interface Transition {
  kind: TransitionKind;
  durationSeconds: number;
}

export interface TransitionInfo {
  durationSeconds: number;
  description: string;
  xfade: string | null;
}

export const TRANSITIONS: Record<TransitionKind, TransitionInfo> = {
  cut: { durationSeconds: 0, description: "Hard cut: no blend, the next clip starts at once.", xfade: null },
  fade: { durationSeconds: 0.5, description: "Crossfade through the outgoing clip into the incoming one.", xfade: "fade" },
  crossfade: { durationSeconds: 0.5, description: "Dissolve-style crossfade between the two clips.", xfade: "fade" },
  dissolve: { durationSeconds: 0.5, description: "Pixel dissolve between the two clips.", xfade: "dissolve" },
  "slide-left": { durationSeconds: 0.5, description: "The incoming clip slides in from the right.", xfade: "slideleft" },
  "slide-right": { durationSeconds: 0.5, description: "The incoming clip slides in from the left.", xfade: "slideright" },
  "slide-up": { durationSeconds: 0.5, description: "The incoming clip slides in from below.", xfade: "slideup" },
  "slide-down": { durationSeconds: 0.5, description: "The incoming clip slides in from above.", xfade: "slidedown" },
  "wipe-left": { durationSeconds: 0.5, description: "A wipe edge travels left across the frame.", xfade: "wipeleft" },
  "wipe-right": { durationSeconds: 0.5, description: "A wipe edge travels right across the frame.", xfade: "wiperight" },
  "wipe-up": { durationSeconds: 0.5, description: "A wipe edge travels up across the frame.", xfade: "wipeup" },
  "wipe-down": { durationSeconds: 0.5, description: "A wipe edge travels down across the frame.", xfade: "wipedown" },
};

/** The ffmpeg `xfade` filter joining two clips, or "" for a cut. */
export function xfadeFilter(transition: Transition, offsetSeconds: number): string {
  const info = TRANSITIONS[transition.kind];
  if (!info) throw new RangeError(`Unknown transition: ${String(transition.kind)}`);
  checkFinite(transition.durationSeconds, "Transition duration");
  checkFinite(offsetSeconds, "Transition offset");
  if (transition.kind !== "cut" && transition.durationSeconds <= 0) {
    throw new RangeError("Transition duration must be more than zero seconds.");
  }
  if (offsetSeconds < 0) throw new RangeError("Transition offset must be zero or more seconds.");
  if (info.xfade === null) return "";
  return `xfade=transition=${info.xfade}:duration=${fmt(transition.durationSeconds)}:offset=${fmt(offsetSeconds)}`;
}
