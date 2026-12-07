import { describe, expect, it } from "vitest";

import { calculateZakat, netHalalIncome, purifyImpureIncome, ZAKAT_RATE } from "./zakat.ts";

describe("calculateZakat", () => {
  it("charges 2.5% of zakatable wealth above nisab", () => {
    expect(ZAKAT_RATE).toBe(0.025);
    const result = calculateZakat({ zakatableWealth: 1000000, nisab: 500000 });
    expect(result.aboveNisab).toBe(true);
    expect(result.zakatDue).toBe(25000);
    expect(result.totalDue).toBe(25000);
  });

  it("charges nothing below nisab", () => {
    const result = calculateZakat({ zakatableWealth: 400000, nisab: 500000 });
    expect(result.aboveNisab).toBe(false);
    expect(result.zakatDue).toBe(0);
    expect(result.totalDue).toBe(0);
  });

  it("charges nothing when the lunar year has not passed", () => {
    const result = calculateZakat({ zakatableWealth: 1000000, nisab: 500000, lunarYearPassed: false });
    expect(result.aboveNisab).toBe(true);
    expect(result.zakatDue).toBe(0);
  });

  it("adds purification in full on top of Zakat, never netting it off", () => {
    const result = calculateZakat({ zakatableWealth: 1000000, nisab: 500000, impureIncome: 4000 });
    expect(result.purificationDue).toBe(4000);
    expect(result.totalDue).toBe(29000);
  });

  it("still requires purification when no Zakat is due", () => {
    const result = calculateZakat({ zakatableWealth: 100000, nisab: 500000, impureIncome: 1500 });
    expect(result.zakatDue).toBe(0);
    expect(result.purificationDue).toBe(1500);
    expect(result.totalDue).toBe(1500);
  });

  it("rejects a missing, zero or negative nisab and negative wealth", () => {
    expect(() => calculateZakat({ zakatableWealth: 100000, nisab: 0 })).toThrow(RangeError);
    expect(() => calculateZakat({ zakatableWealth: 100000, nisab: -1 })).toThrow(RangeError);
    expect(() => calculateZakat({ zakatableWealth: -5, nisab: 500000 })).toThrow(RangeError);
  });
});

describe("purification", () => {
  it("donates impure income in full", () => {
    expect(purifyImpureIncome(2500)).toBe(2500);
    expect(purifyImpureIncome(0)).toBe(0);
  });

  it("never counts impure income as income", () => {
    expect(netHalalIncome(100000, 4000)).toBe(96000);
    expect(() => netHalalIncome(1000, 2000)).toThrow(RangeError);
  });
});
