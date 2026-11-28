/**
 * Zakat calculation.
 *
 * Zakat is 2.5% of zakatable wealth held above the nisab threshold for a
 * lunar year. The nisab is supplied by the caller in rupees: no gold or
 * silver price is hardcoded here, because prices move and the caller (or
 * their advisor) picks the basis. Impure income, such as interest earned,
 * is purified by donating it in full; it is never counted as income.
 */
export const ZAKAT_RATE = 0.025;

export interface ZakatInput {
  zakatableWealth: number;
  nisab: number;
  impureIncome?: number;
  lunarYearPassed?: boolean;
}

export interface ZakatResult {
  aboveNisab: boolean;
  zakatDue: number;
  purificationDue: number;
  totalDue: number;
}

function checkNonNegative(value: number, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${field} must be a finite number of at least 0.`);
  }
  return value;
}

export function purifyImpureIncome(impureIncome: number): number {
  return checkNonNegative(impureIncome, "impureIncome");
}

export function netHalalIncome(grossIncome: number, impureIncome: number): number {
  const gross = checkNonNegative(grossIncome, "grossIncome");
  const impure = checkNonNegative(impureIncome, "impureIncome");
  if (impure > gross) throw new RangeError("impureIncome must not exceed grossIncome.");
  return gross - impure;
}

export function calculateZakat(input: ZakatInput): ZakatResult {
  const wealth = checkNonNegative(input.zakatableWealth, "zakatableWealth");
  const nisab = input.nisab;
  if (typeof nisab !== "number" || !Number.isFinite(nisab) || nisab <= 0) {
    throw new RangeError("nisab must be a finite number greater than 0.");
  }
  const impure = checkNonNegative(input.impureIncome ?? 0, "impureIncome");
  const aboveNisab = wealth >= nisab;
  const lunarYearPassed = input.lunarYearPassed ?? true;
  const zakatDue = aboveNisab && lunarYearPassed ? Math.round(wealth * ZAKAT_RATE) : 0;
  const purificationDue = purifyImpureIncome(impure);
  return {
    aboveNisab,
    zakatDue,
    purificationDue,
    totalDue: zakatDue + purificationDue,
  };
}
