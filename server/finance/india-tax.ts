/**
 * Indian income-tax computation for the NEW regime, FY 2026-27
 * (1 April 2026 to 31 March 2027, Income-tax Act, 2025, section 202).
 *
 * Slabs verified 2026-11-29 against EY's Budget 2026 summary, Quicko and
 * aaptaxlaw: up to Rs 4,00,000 nil; 4-8 lakh 5%; 8-12 lakh 10%; 12-16 lakh
 * 15%; 16-20 lakh 20%; 20-24 lakh 25%; above 24 lakh 30%. The Finance Act,
 * 2026 kept the previous year's slab rates.
 *
 * Slab computation only: no rebate, surcharge, cess, standard deduction or
 * old-regime comparison is applied here. Verify the slabs at filing time;
 * rates change with each Budget.
 */
export interface TaxSlab {
  upTo: number | null;
  ratePct: number;
}

export const TAX_YEAR = "FY 2026-27";

export const NEW_REGIME_SLABS_2026_27: TaxSlab[] = [
  { upTo: 400000, ratePct: 0 },
  { upTo: 800000, ratePct: 5 },
  { upTo: 1200000, ratePct: 10 },
  { upTo: 1600000, ratePct: 15 },
  { upTo: 2000000, ratePct: 20 },
  { upTo: 2400000, ratePct: 25 },
  { upTo: null, ratePct: 30 },
];

export interface SlabBreakdown {
  slab: string;
  taxableInSlab: number;
  tax: number;
}

export interface NewRegimeTaxResult {
  taxYear: string;
  taxableIncome: number;
  tax: number;
  breakdown: SlabBreakdown[];
  verifyAtFilingNote: string;
}

const VERIFY_NOTE =
  "Slabs as verified for FY 2026-27. Verify at filing time: rates change with each Budget. " +
  "Rebate, surcharge, cess and deductions are not included in this slab computation.";

export function computeNewRegimeTax(taxableIncome: number): NewRegimeTaxResult {
  if (typeof taxableIncome !== "number" || !Number.isFinite(taxableIncome) || taxableIncome < 0) {
    throw new RangeError("taxableIncome must be a finite number of at least 0.");
  }
  let lower = 0;
  let tax = 0;
  const breakdown: SlabBreakdown[] = [];
  for (const slab of NEW_REGIME_SLABS_2026_27) {
    const upper = slab.upTo ?? Number.POSITIVE_INFINITY;
    const inSlab = Math.max(0, Math.min(taxableIncome, upper) - lower);
    const slabTax = (inSlab * slab.ratePct) / 100;
    tax += slabTax;
    breakdown.push({
      slab: slab.upTo === null ? `Above Rs ${lower.toLocaleString("en-IN")}` : `Rs ${lower.toLocaleString("en-IN")} to Rs ${upper.toLocaleString("en-IN")}`,
      taxableInSlab: inSlab,
      tax: Math.round(slabTax),
    });
    lower = upper;
    if (taxableIncome <= upper) break;
  }
  return {
    taxYear: TAX_YEAR,
    taxableIncome,
    tax: Math.round(tax),
    breakdown,
    verifyAtFilingNote: VERIFY_NOTE,
  };
}
