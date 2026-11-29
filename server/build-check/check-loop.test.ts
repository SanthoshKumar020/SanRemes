import { describe, expect, it } from "vitest";

import {
  checkBuild,
  compareMeasurements,
  compareOutline,
  compareScreenshot,
  compareText,
  DEFAULT_CHECK_ROUNDS,
  refinePlan,
  type Mismatch,
} from "./check-loop.ts";

describe("compareText", () => {
  it("lists what the build lacks and what it adds", () => {
    const mismatches = compareText("Welcome\nSign in\nPricing", "Welcome\nPricing\nBlog", "text");
    expect(mismatches.map((m) => [m.kind, m.expected ?? m.actual])).toEqual([
      ["missing", "Sign in"],
      ["extra", "Blog"],
    ]);
    expect(mismatches.every((m) => m.resolvable)).toBe(true);
  });

  it("passes identical text", () => {
    expect(compareText("A\nB", "A\nB", "text")).toEqual([]);
  });
});

describe("compareOutline", () => {
  it("reports a changed item at its position", () => {
    const mismatches = compareOutline(["Home", "Pricing", "Contact"], ["Home", "Prices", "Contact"], "outline");
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]?.kind).toBe("different");
    expect(mismatches[0]?.expected).toBe("Pricing");
    expect(mismatches[0]?.actual).toBe("Prices");
  });

  it("reports a missing trailing item", () => {
    const mismatches = compareOutline(["Home", "Pricing"], ["Home"], "outline");
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]?.kind).toBe("missing");
  });
});

describe("compareMeasurements", () => {
  it("passes inside tolerance and fails outside it", () => {
    expect(compareMeasurements({ header: 64 }, { header: 65 }, 1)).toEqual([]);
    const mismatches = compareMeasurements({ header: 64 }, { header: 72 }, 1);
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]?.kind).toBe("different");
    expect(mismatches[0]?.detail).toContain("72px against 64px");
  });

  it("treats a missing measurement as a mismatch, not a pass", () => {
    const mismatches = compareMeasurements({ header: 64 }, {}, 1);
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]?.kind).toBe("missing");
  });
});

describe("compareScreenshot", () => {
  it("passes on identical hashes", () => {
    expect(compareScreenshot("abc", "abc", "hero")).toEqual([]);
  });

  it("never guesses at differing screenshots: unverifiable, not resolvable", () => {
    const mismatches = compareScreenshot("abc", "def", "hero");
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]?.kind).toBe("different");
    expect(mismatches[0]?.resolvable).toBe(false);
    expect(mismatches[0]?.detail).toContain("craft-anything engine");
  });

  it("reports a missing screenshot as unverifiable", () => {
    const mismatches = compareScreenshot(undefined, "def", "hero");
    expect(mismatches[0]?.kind).toBe("unverifiable");
    expect(mismatches[0]?.resolvable).toBe(false);
  });
});

describe("checkBuild", () => {
  it("runs every supported comparison and adds the screenshot check", () => {
    const mismatches = checkBuild(
      { text: "A\nB", outline: ["A", "B"], measurements: { w: 100 }, screenshotSha256: "x" },
      { text: "A", outline: ["A"], measurements: { w: 100 }, screenshotSha256: "x" },
    );
    expect(mismatches.map((m) => m.kind)).toEqual(["missing", "missing"]);
  });

  it("skips comparisons with no observation on either side", () => {
    expect(checkBuild({}, {})).toHaveLength(1);
    expect(checkBuild({}, {})[0]?.kind).toBe("unverifiable");
  });
});

describe("refinePlan", () => {
  const missing: Mismatch = { kind: "missing", where: "text", expected: "Sign in", detail: "Add the Sign in link.", resolvable: true };
  const pixel: Mismatch = { kind: "different", where: "screenshot", detail: "Screenshots differ.", resolvable: false };

  it("orders fixes missing first and keeps unresolvable mismatches out of the steps", () => {
    const plan = refinePlan([pixel, missing], 0);
    expect(plan.steps).toEqual(["Add the Sign in link."]);
    expect(plan.remaining).toEqual([pixel]);
    expect(plan.done).toBe(false);
    expect(plan.nextRound).toBe(1);
  });

  it("is done when nothing resolvable remains", () => {
    const plan = refinePlan([pixel], 1);
    expect(plan.done).toBe(true);
    expect(plan.nextRound).toBeNull();
    expect(plan.steps).toEqual([]);
  });

  it("stops when the rounds are spent, even with fixes left", () => {
    const plan = refinePlan([missing], DEFAULT_CHECK_ROUNDS);
    expect(plan.done).toBe(true);
    expect(plan.nextRound).toBeNull();
    expect(plan.steps).toEqual(["Add the Sign in link."]);
  });
});
