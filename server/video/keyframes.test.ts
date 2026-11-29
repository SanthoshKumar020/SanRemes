import { describe, expect, it } from "vitest";

import {
  TRANSITIONS,
  cubicBezierY,
  easingFunction,
  fadeInOutFilter,
  opacityFilter,
  overlayPositionOptions,
  rotateFilter,
  sampleScalarTrack,
  sampleTrack,
  scaleFilter,
  trackExpression,
  validateTrack,
  xfadeFilter,
  zoompanFilter,
  type KeyframeTrack,
} from "./keyframes.ts";

const linearTrack: KeyframeTrack = {
  property: "opacity",
  keys: [
    { time: 0, value: 0 },
    { time: 2, value: 1 },
  ],
};

describe("easingFunction", () => {
  it("returns the endpoints and the midpoint for every named easing", () => {
    for (const easing of ["linear", "ease-in", "ease-out", "ease-in-out"] as const) {
      const fn = easingFunction(easing);
      expect(fn(0)).toBe(0);
      expect(fn(1)).toBe(1);
    }
    expect(easingFunction("ease-in")(0.5)).toBeCloseTo(0.125, 10);
    expect(easingFunction("ease-out")(0.5)).toBeCloseTo(0.875, 10);
    expect(easingFunction("ease-in-out")(0.5)).toBe(0.5);
    expect(easingFunction("ease-in-out")(0.25)).toBeCloseTo(0.0625, 10);
  });

  it("solves a cubic-bezier curve symmetrically", () => {
    expect(cubicBezierY(0.42, 0, 0.58, 1, 0.5)).toBeCloseTo(0.5, 6);
    expect(cubicBezierY(0.42, 0, 0.58, 1, 0)).toBe(0);
    expect(cubicBezierY(0.42, 0, 0.58, 1, 1)).toBe(1);
    expect(easingFunction({ cubicBezier: [0.42, 0, 0.58, 1] })(0.5)).toBeCloseTo(0.5, 6);
  });
});

describe("sampleTrack", () => {
  it("interpolates linearly and clamps outside the keys", () => {
    expect(sampleScalarTrack(linearTrack, 1)).toBe(0.5);
    expect(sampleScalarTrack(linearTrack, -1)).toBe(0);
    expect(sampleScalarTrack(linearTrack, 99)).toBe(1);
  });

  it("applies ease-in to the leaving segment", () => {
    const track: KeyframeTrack = {
      property: "scale",
      keys: [
        { time: 0, value: 1, easing: "ease-in" },
        { time: 2, value: 2 },
      ],
    };
    expect(sampleScalarTrack(track, 1)).toBeCloseTo(1.125, 10);
  });

  it("holds the leaving key's value when its easing is hold", () => {
    const track: KeyframeTrack = {
      property: "opacity",
      keys: [
        { time: 0, value: 0, easing: "hold" },
        { time: 1, value: 1 },
        { time: 2, value: 0 },
      ],
    };
    expect(sampleScalarTrack(track, 0.9)).toBe(0);
    expect(sampleScalarTrack(track, 1.5)).toBe(0.5);
  });

  it("interpolates vector values component-wise", () => {
    const track: KeyframeTrack = {
      property: "position",
      keys: [
        { time: 0, value: [0, 100] },
        { time: 4, value: [400, 0] },
      ],
    };
    expect(sampleTrack(track, 1)).toEqual([100, 75]);
    expect(() => sampleScalarTrack(track, 1)).toThrow(TypeError);
  });

  it("rejects empty, unsorted, mixed-shape and bad-bezier tracks", () => {
    expect(() => validateTrack({ property: "x", keys: [] })).toThrow(RangeError);
    expect(() => validateTrack({ property: "x", keys: [{ time: 2, value: 0 }, { time: 1, value: 1 }] })).toThrow(RangeError);
    expect(() => validateTrack({ property: "x", keys: [{ time: 0, value: 0 }, { time: 1, value: [0, 1] }] })).toThrow(RangeError);
    expect(() => validateTrack({ property: "x", keys: [{ time: 0, value: 0, easing: { cubicBezier: [2, 0, 0.5, 1] } }, { time: 1, value: 1 }] })).toThrow(RangeError);
    expect(() => validateTrack({ property: " ", keys: [{ time: 0, value: 0 }] })).toThrow(RangeError);
  });
});

describe("trackExpression", () => {
  it("is a constant for a single key", () => {
    expect(trackExpression({ property: "opacity", keys: [{ time: 0, value: 0.5 }] })).toBe("0.5");
  });

  it("builds a guarded piecewise expression for a linear track", () => {
    const expr = trackExpression(linearTrack);
    expect(expr).toBe("if(lt(t,0),0,if(lt(t,2),0+(1-0)*((((t)-0)/(2-0))),1))");
  });

  it("uses pow for ease-in and a constant segment for hold", () => {
    const eased = trackExpression({
      property: "scale",
      keys: [{ time: 0, value: 1, easing: "ease-in" }, { time: 2, value: 2 }],
    });
    expect(eased).toContain("pow((((t)-0)/(2-0)),3)");
    const held = trackExpression({
      property: "opacity",
      keys: [{ time: 0, value: 0, easing: "hold" }, { time: 1, value: 1 }],
    });
    expect(held).toContain("if(lt(t,1),0,1)");
  });

  it("refuses vector tracks and honours a custom time variable", () => {
    expect(() => trackExpression({
      property: "position",
      keys: [{ time: 0, value: [0, 0] }, { time: 1, value: [1, 1] }],
    })).toThrow(TypeError);
    expect(trackExpression(linearTrack, "n")).toContain("lt(n,2)");
  });
});

describe("filter compilers", () => {
  it("compiles opacity, scale, zoompan, rotation and overlay position", () => {
    expect(opacityFilter(linearTrack)).toBe(
      "format=rgba,geq=lum_expr='lum(X,Y)':a='255*(if(lt(T,0),0,if(lt(T,2),0+(1-0)*((((T)-0)/(2-0))),1)))'",
    );
    expect(scaleFilter(linearTrack)).toContain("scale=eval=frame:w='trunc(iw*(");
    expect(scaleFilter(linearTrack)).toContain(")/2)*2':h='trunc(ih*(");
    expect(zoompanFilter(linearTrack, 1080, 1920)).toContain("zoompan=z='if(lt(time,0),0,");
    expect(zoompanFilter(linearTrack, 1080, 1920)).toContain("s=1080x1920");
    expect(() => zoompanFilter(linearTrack, 0, 1920)).toThrow(RangeError);
    expect(rotateFilter({ property: "rotation", keys: [{ time: 0, value: 0 }, { time: 1, value: 90 }] }))
      .toContain("*PI/180");
    const pos = overlayPositionOptions(
      { property: "x", keys: [{ time: 0, value: 0 }, { time: 1, value: 100 }] },
      { property: "y", keys: [{ time: 0, value: 50 }] },
    );
    expect(pos).toBe("x='if(lt(t,0),0,if(lt(t,1),0+(100-0)*((((t)-0)/(1-0))),100))':y='50'");
  });

  it("builds matching fade in and out", () => {
    expect(fadeInOutFilter(3)).toBe("fade=t=in:st=0:d=0.5,fade=t=out:st=2.5:d=0.5");
    expect(fadeInOutFilter(4, 1)).toBe("fade=t=in:st=0:d=1,fade=t=out:st=3:d=1");
    expect(() => fadeInOutFilter(0.8)).toThrow(RangeError);
  });
});

describe("transitions", () => {
  it("maps every named transition to its xfade name or a cut", () => {
    expect(TRANSITIONS["slide-left"].xfade).toBe("slideleft");
    expect(TRANSITIONS["wipe-down"].xfade).toBe("wipedown");
    expect(TRANSITIONS.cut.xfade).toBeNull();
    expect(xfadeFilter({ kind: "cut", durationSeconds: 0 }, 2)).toBe("");
    expect(xfadeFilter({ kind: "crossfade", durationSeconds: 0.5 }, 2.5))
      .toBe("xfade=transition=fade:duration=0.5:offset=2.5");
    expect(xfadeFilter({ kind: "wipe-left", durationSeconds: 1 }, 5))
      .toBe("xfade=transition=wipeleft:duration=1:offset=5");
  });

  it("rejects non-positive durations and negative offsets", () => {
    expect(() => xfadeFilter({ kind: "fade", durationSeconds: 0 }, 1)).toThrow(RangeError);
    expect(() => xfadeFilter({ kind: "fade", durationSeconds: 0.5 }, -1)).toThrow(RangeError);
  });
});
