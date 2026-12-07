import { describe, expect, it } from "vitest";

import type { BreakerState } from "./drivers/circuit-breaker.ts";
import { fusionRoutes, pickFromTier, routeFusion, tierForUsage, type FusionRoutes } from "./fusion.ts";

const ROUTES: FusionRoutes = {
  frontier: ["frontier-a", "frontier-b"],
  middle: ["middle-a", "middle-b"],
  cheap: ["cheap-a"],
};

function breakers(open: readonly string[]): Map<string, BreakerState> {
  return new Map(open.map((model) => [model, "open" as BreakerState]));
}

describe("tierForUsage", () => {
  it("stays Frontier at low usage, drops a tier as usage climbs", () => {
    expect(tierForUsage(0)).toBe("frontier");
    expect(tierForUsage(0.49)).toBe("frontier");
    expect(tierForUsage(0.5)).toBe("middle");
    expect(tierForUsage(0.84)).toBe("middle");
    expect(tierForUsage(0.85)).toBe("cheap");
    expect(tierForUsage(1)).toBe("cheap");
  });

  it("clamps out-of-range usage instead of trusting it", () => {
    expect(tierForUsage(-1)).toBe("frontier");
    expect(tierForUsage(2)).toBe("cheap");
    expect(tierForUsage(Number.NaN)).toBe("frontier");
  });
});

describe("fusionRoutes", () => {
  it("tiers the preferred free models first and never invents a model", () => {
    const routes = fusionRoutes(["other-free:free", "google/gemma-4-31b-it:free", "nvidia/nemotron-3-super-120b-a12b:free"]);
    expect(routes.frontier).toEqual(["nvidia/nemotron-3-super-120b-a12b:free", "google/gemma-4-31b-it:free"]);
    expect(routes.middle).toEqual(["other-free:free"]);
    expect(routes.cheap).toEqual(["other-free:free"]);
    expect(fusionRoutes([])).toEqual({ frontier: [], middle: [], cheap: [] });
  });
});

describe("pickFromTier", () => {
  it("skips an open breaker and takes the next model in the tier", () => {
    expect(pickFromTier("frontier", ROUTES, breakers(["frontier-a"]))).toBe("frontier-b");
    expect(pickFromTier("frontier", ROUTES, breakers(["frontier-a", "frontier-b"]))).toBeNull();
  });

  it("allows a half-open breaker its probe attempt", () => {
    const states = new Map<string, BreakerState>([["frontier-a", "half-open"]]);
    expect(pickFromTier("frontier", ROUTES, states)).toBe("frontier-a");
  });
});

describe("routeFusion", () => {
  it("picks from the usage tier when a model is available", () => {
    const pick = routeFusion(0.1, ROUTES);
    expect(pick).toMatchObject({ tier: "frontier", model: "frontier-a" });
  });

  it("drops to the next tier when every model in the usage tier is open, and says so", () => {
    const pick = routeFusion(0.1, ROUTES, breakers(["frontier-a", "frontier-b"]));
    expect(pick).toMatchObject({ tier: "middle", model: "middle-a" });
    expect(pick.reason).toContain("drops to middle");
  });

  it("drops to Cheap at high usage and returns null when every breaker is open", () => {
    expect(routeFusion(0.9, ROUTES)).toMatchObject({ tier: "cheap", model: "cheap-a" });
    const none = routeFusion(0.1, ROUTES, breakers(["frontier-a", "frontier-b", "middle-a", "middle-b", "cheap-a"]));
    expect(none).toMatchObject({ tier: "cheap", model: null });
    expect(none.reason).toContain("all breakers are open");
  });
});
