import { describe, expect, it } from "vitest";
import {
  createFlowTracker, homeSectionOrders, isRageClick, normalizeConfig, normalizeSettings,
  normalizeSummary, sanitizeCopy, sanitizeMetrics, sanitizeUiConfig, setCachedTier,
  shouldSendEvent, improvementTier,
} from "./improvement";

describe("sanitizeUiConfig", () => {
  it("keeps only allowlisted sections, density and copy keys", () => {
    const ui = sanitizeUiConfig({
      homeOrder: ["bots", "recent", "bots", "not-a-section", 42],
      hidden: ["goals", "<script>"],
      density: "compact",
      copy: { "home.heading": "Welcome back", "home.evil": "x", "chat.title": "y" },
      script: "alert(1)",
    });
    expect(ui.homeOrder).toEqual(["bots", "recent"]);
    expect(ui.hidden).toEqual(["goals"]);
    expect(ui.density).toBe("compact");
    expect(ui.copy).toEqual({ "home.heading": "Welcome back" });
  });

  it("rejects HTML and JS in copy", () => {
    for (const bad of [
      "<b>Hi</b>",
      "<script>alert(1)</script>",
      "javascript:alert(1)",
      "Hi onclick=alert(1)",
      "Visit https://example.com",
      "{{constructor}}",
      "x".repeat(81),
      "",
      42,
      null,
    ]) {
      expect(sanitizeCopy(bad)).toBeNull();
    }
    expect(sanitizeCopy("  Start   a company  ")).toBe("Start a company");
    const ui = sanitizeUiConfig({ copy: { "home.heading": "<img src=x onerror=alert(1)>" } });
    expect(ui.copy).toEqual({});
  });

  it("falls back to defaults for junk input", () => {
    expect(sanitizeUiConfig(null)).toEqual({ homeOrder: [], hidden: [], density: "comfortable", copy: {} });
    expect(sanitizeUiConfig({ density: "tiny" }).density).toBe("comfortable");
  });
});

describe("homeSectionOrders", () => {
  it("puts listed sections first and keeps the rest in natural order", () => {
    const orders = homeSectionOrders(sanitizeUiConfig({ homeOrder: ["goals", "bots"] }));
    expect(orders.get("goals")).toBe(0);
    expect(orders.get("bots")).toBe(1);
    expect(orders.get("attention")).toBe(2);
    expect(orders.get("flagship")).toBe(3);
  });
});

describe("isRageClick", () => {
  it("fires on the third click on the same target inside a second", () => {
    const history = [
      { target: "button.flagship", at: 1_000 },
      { target: "button.flagship", at: 1_300 },
    ];
    expect(isRageClick(history, { target: "button.flagship", at: 1_600 })).toBe(true);
    expect(isRageClick(history, { target: "button.bots", at: 1_600 })).toBe(false);
    expect(isRageClick(history.slice(0, 1), { target: "button.flagship", at: 1_600 })).toBe(false);
  });

  it("ignores clicks outside the window", () => {
    const history = [
      { target: "button.flagship", at: 0 },
      { target: "button.flagship", at: 100 },
    ];
    expect(isRageClick(history, { target: "button.flagship", at: 1_500 })).toBe(false);
  });
});

describe("tier gating and metric sanitization", () => {
  it("sends nothing at tier 0 and throttles repeats above it", () => {
    expect(shouldSendEvent("rage_click", 0, 10_000)).toBe(false);
    expect(shouldSendEvent("rage_click", 1, 10_000)).toBe(true);
    expect(shouldSendEvent("not a token!", 2, 10_000)).toBe(false);
  });

  it("defaults to tier 0 until settings load", () => {
    setCachedTier(0);
    expect(improvementTier()).toBe(0);
    setCachedTier(2);
    expect(improvementTier()).toBe(2);
    setCachedTier(0);
  });

  it("drops anything that could carry user content", () => {
    expect(sanitizeMetrics({
      target: "button.flagship",
      durationMs: 1200,
      completed: false,
      note: "the user typed this sentence",
      email: "someone@example.com",
      ratio: Number.NaN,
    })).toEqual({ target: "button.flagship", durationMs: 1200, completed: false });
  });
});

describe("createFlowTracker", () => {
  it("reports abandonment with duration and stays quiet after completion", () => {
    const sent: Array<[string, unknown]> = [];
    let now = 1_000;
    const tracker = createFlowTracker((event, metrics) => sent.push([event, metrics]), () => now);
    tracker.start("company-wizard");
    now = 4_000;
    tracker.abandon("company-wizard", "name");
    expect(sent).toEqual([["flow_abandon", { flow: "company-wizard", step: "name", durationMs: 3_000 }]]);
    tracker.start("company-wizard");
    tracker.complete("company-wizard");
    tracker.abandon("company-wizard");
    expect(sent).toHaveLength(1);
  });
});

describe("normalizers tolerate server shape drift", () => {
  it("settings default to off", () => {
    expect(normalizeSettings({})).toEqual({ tier: 0 });
    expect(normalizeSettings({ tier: 9 })).toEqual({ tier: 0 });
    expect(normalizeSettings({ settings: { tier: 1, configUrl: " https://cfg.example " } }))
      .toEqual({ tier: 1, configUrl: "https://cfg.example" });
  });

  it("summary counts and total", () => {
    expect(normalizeSummary({ counts: { rage_click: 3, dead_click: 2 }, total: 5 }))
      .toEqual({ counts: { rage_click: 3, dead_click: 2 }, total: 5 });
    expect(normalizeSummary({ byEvent: { rage_click: 3 } }).total).toBe(3);
    expect(normalizeSummary(null)).toEqual({ counts: {}, total: 0 });
  });

  it("config version and sanitized ui", () => {
    const config = normalizeConfig({
      bundle: { version: "2026-12-23.1" },
      ui: { density: "spacious", copy: { "home.tagline": "<b>no</b>" } },
    });
    expect(config.version).toBe("2026-12-23.1");
    expect(config.ui.density).toBe("spacious");
    expect(config.ui.copy).toEqual({});
    expect(normalizeConfig({}).version).toBeNull();
  });
});
