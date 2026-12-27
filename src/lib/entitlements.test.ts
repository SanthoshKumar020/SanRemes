import { describe, expect, it } from "vitest";
import {
  detectPriceRegion, entitlementFor, formatInr, formatPrice, hasAccount, hasPro,
  planById, PLANS, pricingForRegion, TRIAL_DAYS, trialEndsAt,
} from "./entitlements";

const NOW = new Date("2026-12-27T12:00:00Z");

describe("plans", () => {
  it("prices Free, Pro and Founder Lifetime as agreed", () => {
    expect(planById("free").monthlyInr).toBe(0);
    expect(planById("pro").monthlyInr).toBe(399);
    expect(planById("pro").yearlyInr).toBe(2_999);
    expect(planById("founder").oneTimeInr).toBe(4_999);
    expect(planById("founder").seatCap).toBe(100);
    expect(PLANS).toHaveLength(3);
  });

  it("formats rupees for India", () => {
    expect(formatInr(399)).toBe("₹399");
    expect(formatInr(2_999)).toBe("₹2,999");
    expect(formatInr(4_999)).toBe("₹4,999");
  });

  it("shows prices per country: INR India, GBP UK, EUR Europe, USD rest", () => {
    expect(detectPriceRegion("Asia/Kolkata", "en-IN")).toBe("IN");
    expect(detectPriceRegion("Europe/London", "en-GB")).toBe("UK");
    expect(detectPriceRegion("Europe/Berlin", "de-DE")).toBe("EU");
    expect(detectPriceRegion("America/New_York", "en-US")).toBe("GLOBAL");
    expect(formatPrice(pricingForRegion("IN").proMonthly, pricingForRegion("IN"))).toBe("₹399");
    expect(formatPrice(pricingForRegion("UK").proMonthly, pricingForRegion("UK"))).toBe("£19");
    expect(formatPrice(pricingForRegion("EU").proYearly, pricingForRegion("EU"))).toBe("€149");
    expect(formatPrice(pricingForRegion("GLOBAL").proMonthly, pricingForRegion("GLOBAL"))).toBe("$19");
  });
});

describe("entitlementFor", () => {
  it("treats no profile as a guest with no account and no Pro", () => {
    const entitlement = entitlementFor(null, NOW);
    expect(entitlement).toEqual({ kind: "guest" });
    expect(hasAccount(entitlement)).toBe(false);
    expect(hasPro(entitlement)).toBe(false);
  });

  it("gives a new account Free with the trial still available", () => {
    const entitlement = entitlementFor({ plan: "free" }, NOW);
    expect(entitlement).toEqual({ kind: "free", trialAvailable: true });
    expect(hasAccount(entitlement)).toBe(true);
    expect(hasPro(entitlement)).toBe(false);
  });

  it("counts a running trial as Pro and reports whole days left", () => {
    const entitlement = entitlementFor(
      { plan: "free", trial_started_at: "2026-12-20T12:00:00Z", trial_ends_at: "2027-01-03T12:00:00Z" },
      NOW,
    );
    expect(entitlement.kind).toBe("trial");
    if (entitlement.kind === "trial") expect(entitlement.daysLeft).toBe(7);
    expect(hasPro(entitlement)).toBe(true);
  });

  it("falls back to Free after the trial, with no second trial", () => {
    const entitlement = entitlementFor(
      { plan: "free", trial_started_at: "2026-12-01T12:00:00Z", trial_ends_at: "2026-12-15T12:00:00Z" },
      NOW,
    );
    expect(entitlement).toEqual({ kind: "free", trialAvailable: false });
    expect(hasPro(entitlement)).toBe(false);
  });

  it("ends the trial exactly at its end time", () => {
    const ends = trialEndsAt(NOW);
    expect(ends.getTime() - NOW.getTime()).toBe(TRIAL_DAYS * 24 * 60 * 60 * 1000);
    const profile = { plan: "free", trial_started_at: NOW.toISOString(), trial_ends_at: ends.toISOString() };
    expect(entitlementFor(profile, ends).kind).toBe("free");
    expect(entitlementFor(profile, new Date(ends.getTime() - 1)).kind).toBe("trial");
  });

  it("keeps paid plans Pro even with an expired trial on the row", () => {
    const expired = { trial_started_at: "2026-01-01T00:00:00Z", trial_ends_at: "2026-01-15T00:00:00Z" };
    expect(entitlementFor({ plan: "pro", ...expired }, NOW)).toEqual({ kind: "pro" });
    expect(entitlementFor({ plan: "founder", founder_number: 7, ...expired }, NOW))
      .toEqual({ kind: "founder", founderNumber: 7 });
    expect(hasPro(entitlementFor({ plan: "founder" }, NOW))).toBe(true);
  });

  it("ignores unknown plans and broken dates instead of granting Pro", () => {
    expect(entitlementFor({ plan: "enterprise" }, NOW).kind).toBe("free");
    expect(entitlementFor({ plan: "free", trial_started_at: "soon", trial_ends_at: "later" }, NOW))
      .toEqual({ kind: "free", trialAvailable: false });
  });
});
