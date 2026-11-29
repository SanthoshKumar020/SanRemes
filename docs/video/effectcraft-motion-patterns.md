# EffectCraft motion patterns in SanRemes

EffectCraft (storytold/effectcraft, v0.26.0, commit `0e0d712`, 2026-11-29)
is a pure-Rust motion graphics and compositing studio: compositions of
layers, keyframed properties, 308 effects, expressions, 3D cameras and
lights, and a render queue. SanRemes does not embed it — different
runtime (Rust vs TypeScript/ffmpeg) and no Rust toolchain on this VM —
but ports its motion model into the Motion video stack as TypeScript
patterns. Attribution and the ported-vs-not list live in
`third_party/effectcraft/README.md`.

## Concept → SanRemes implementation

| EffectCraft concept | SanRemes implementation | Gap |
| --- | --- | --- |
| Keyframe: time + value, temporal interpolation linear / Bezier / hold (`crates/keyframe`) | `KeyframeTrack` in `server/video/keyframes.ts`: `{ property, keys: [{ time, value, easing }] }` | No per-side in/out ease pairs; one easing per key, applied to the segment leaving it |
| Ease as speed + influence per dimension; Easy Ease = speed 0, influence 33.33% | Named easings `linear`, `ease-in`, `ease-out`, `ease-in-out`, `hold`, plus arbitrary `{ cubicBezier: [x1, y1, x2, y2] }` | No speed/influence velocity dialog; the cubic-Bezier form covers the same curves |
| Values: Scalar, Vec2, Vec3, Colour, Bool, Enum | `sampleTrack` handles scalar and vector values component-wise | Colour/Bool/Enum values are not sampled; colour tracks are out of scope for ffmpeg expressions |
| Auto-Bezier / continuous-Bezier tangents from neighbours; spatial Bezier motion paths with arc-length tables | Not ported | ffmpeg expressions have no neighbour state; a track's easing is fixed at authoring time |
| Layers: solids, shapes, text, footage, nested comps, nulls, adjustment layers, cameras, lights; parenting, track mattes, 38 blend modes, motion blur | Not ported as a layer model | Motion's local provider already assembles scenes as labelled ffmpeg inputs (`server/motion-local.ts`); keyframe tracks animate one property of one such input at a time |
| Effects: 308 built-ins, each with named parameters in a fixed order | Not ported | Only the animatable transform properties (opacity, scale, rotation, position) and fades are compiled; effect parameters are not modelled |
| Expressions: JavaScript (`wiggle`, `loopOut`, `thisComp.layer("…")`) | Not ported | The ffmpeg expression compiler is the expression surface: `trackExpression` emits `if`/`pow` expressions ffmpeg evaluates per frame |
| Transitions | `TRANSITIONS` + `xfadeFilter` in `server/video/keyframes.ts` | EffectCraft has one transition effect in its catalog (`ec.transition.cardwipe`); the SanRemes library maps named transitions onto ffmpeg's `xfade` instead |
| Render queue, `.ecproj` versioned JSON projects, Lottie import/export | Not ported | Out of scope: Motion renders single prompt videos, it does not keep projects |

## How to use the library

All of it is pure functions in `server/video/keyframes.ts` — nothing runs
ffmpeg, it only builds filter strings the Motion path passes to it.

```ts
import {
  fadeInOutFilter,
  opacityFilter,
  sampleTrack,
  scaleFilter,
  xfadeFilter,
  type KeyframeTrack,
} from "./keyframes.ts";

const fadeIn: KeyframeTrack = {
  property: "opacity",
  keys: [
    { time: 0, value: 0, easing: "ease-out" },
    { time: 1, value: 1 },
  ],
};

sampleTrack(fadeIn, 0.5); // 0.875
opacityFilter(fadeIn);
// format=rgba,geq=lum_expr='lum(X,Y)':a='255*(if(lt(T,0),0,...))'

const zoom: KeyframeTrack = {
  property: "scale",
  keys: [
    { time: 0, value: 1, easing: "ease-in-out" },
    { time: 3, value: 1.2 },
  ],
};
scaleFilter(zoom); // scale=eval=frame:w='trunc(iw*(...)/2)*2':h='...'
```

Joining two clips with a transition:

```ts
xfadeFilter({ kind: "crossfade", durationSeconds: 0.5 }, 2.5);
// xfade=transition=fade:duration=0.5:offset=2.5
xfadeFilter({ kind: "cut", durationSeconds: 0 }, 2.5); // "" — plain concat
```

A plain fade in/out on a clip needs no track at all:

```ts
fadeInOutFilter(3); // fade=t=in:st=0:d=0.5,fade=t=out:st=2.5:d=0.5
```

## ffmpeg facts the compilers depend on

These were verified against the ffmpeg on this machine (8.1.2, 2026-11-29),
not assumed from the docs:

- `colorchannelmixer` takes no time variable at all (`t` and `n` are both
  undefined there), so opacity animation goes through `geq`'s alpha
  channel instead, with `T` as the time in seconds and values scaled 0..255.
  `geq` also needs a luminance expression, hence `lum_expr='lum(X,Y)'`.
  It is per-pixel and slow; use `fade` for simple in/out.
- `scale` defaults to `eval=init`, where frame variables are rejected; the
  compiler sets `eval=frame` and quotes each dimension expression.
- `rotate` and `overlay` x/y accept `t`; `zoompan` accepts `time`.
- Every compiled expression is quoted inside its filter option, because
  the commas in `if(lt(...),...)` would otherwise split the filter graph.
- Cubic-Bezier easings compile to a 16-segment piecewise-linear
  approximation in the ffmpeg expression; the TypeScript sampler solves
  the same curve numerically, so the two agree to within a segment.
