import { describe, expect, it } from "vitest";

import { computeNewRegimeTax, NEW_REGIME_SLABS_2026_27, TAX_YEAR } from "./india-tax.ts";

describe("computeNewRegimeTax", () => {
  it("uses the FY 2026-27 new-regime slabs", () => {
    expect(TAX_YEAR).toBe("FY 2026-27");
    expect(NEW_REGIME_SLABS_2026_27.map((s) => s.ratePct)).toEqual([0, 5, 10, 15, 20, 25, 30]);
    expect(NEW_REGIME_SLABS_2026_27[0]?.upTo).toBe(400000);
    expect(NEW_REGIME_SLABS_2026_27.at(-1)?.upTo).toBeNull();
  });

  it("charges no tax up to Rs 4 lakh", () => {
    expect(computeNewRegimeTax(400000).tax).toBe(0);
    expect(computeNewRegimeTax(0).tax).toBe(0);
  });

  it("charges 5% on the slice above Rs 4 lakh", () => {
    expect(computeNewRegimeTax(800000).tax).toBe(20000);
  });

  it("charges Rs 60,000 on Rs 12 lakh", () => {
    const result = computeNewRegimeTax(1200000);
    expect(result.tax).toBe(60000);
    expect(result.breakdown).toHaveLength(3);
  });

  it("charges Rs 4,80,000 on Rs 30 lakh across all seven bands", () => {
    expect(computeNewRegimeTax(3000000).tax).toBe(480000);
  });

  it("carries the verify-at-filing note and no rebate", () => {
    const result = computeNewRegimeTax(1000000);
    expect(result.tax).toBe(40000);
    expect(result.verifyAtFilingNote).toContain("Verify at filing time");
    expect(result.verifyAtFilingNote).toContain("Rebate");
  });

  it("rejects a negative income", () => {
    expect(() => computeNewRegimeTax(-1)).toThrow(RangeError);
  });
});
