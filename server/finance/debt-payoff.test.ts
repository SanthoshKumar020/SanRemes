import { describe, expect, it } from "vitest";

import { buildPayoffPlan, orderDebts, type DebtInput } from "./debt-payoff.ts";

const CARD: DebtInput = { id: "card", name: "Credit card", balance: 60000, annualRatePct: 36, minimumPayment: 3000, shariaStatus: "riba" };
const LOAN: DebtInput = { id: "loan", name: "Personal loan", balance: 200000, annualRatePct: 12, minimumPayment: 8000, shariaStatus: "riba" };
const HALAL: DebtInput = { id: "halal", name: "Murabaha vehicle finance", balance: 150000, annualRatePct: 0, minimumPayment: 5000, shariaStatus: "halal" };

describe("orderDebts", () => {
  it("orders avalanche by rate, highest first", () => {
    expect(orderDebts([LOAN, CARD, HALAL], "avalanche").map((d) => d.id)).toEqual(["card", "loan", "halal"]);
  });

  it("orders snowball by balance, smallest first", () => {
    expect(orderDebts([LOAN, CARD, HALAL], "snowball").map((d) => d.id)).toEqual(["card", "halal", "loan"]);
  });
});

describe("buildPayoffPlan", () => {
  it("pays a single debt off and reports months and interest", () => {
    const plan = buildPayoffPlan([CARD], 10000, "avalanche");
    expect(plan.paysOff).toBe(true);
    expect(plan.monthsToDebtFree).toBeGreaterThan(0);
    expect(plan.monthsToDebtFree).toBeLessThanOrEqual(12);
    expect(plan.totalInterest).toBeGreaterThan(0);
    expect(plan.totalPaid).toBeGreaterThanOrEqual(60000);
  });

  it("avalanche costs no more interest than snowball on the same debts", () => {
    const avalanche = buildPayoffPlan([CARD, LOAN], 25000, "avalanche");
    const snowball = buildPayoffPlan([CARD, LOAN], 25000, "snowball");
    expect(avalanche.paysOff).toBe(true);
    expect(snowball.paysOff).toBe(true);
    expect(avalanche.totalInterest).toBeLessThanOrEqual(snowball.totalInterest);
  });

  it("reports that a payment below the minimums never pays the debt off", () => {
    const plan = buildPayoffPlan([CARD, LOAN], 5000, "avalanche");
    expect(plan.paysOff).toBe(false);
    expect(plan.monthsToDebtFree).toBeNull();
  });

  it("handles no debts as already debt-free", () => {
    const plan = buildPayoffPlan([], 10000, "snowball");
    expect(plan.paysOff).toBe(true);
    expect(plan.monthsToDebtFree).toBe(0);
    expect(plan.totalInterest).toBe(0);
  });

  it("never outputs a new-loan action", () => {
    const plan = buildPayoffPlan([CARD, LOAN, HALAL], 25000, "avalanche");
    expect(plan.actions.length).toBeGreaterThan(0);
    for (const action of plan.actions) {
      expect(action.type).not.toBe("new-loan");
      expect(action.detail.toLowerCase()).not.toContain("new loan");
      expect(action.detail.toLowerCase()).not.toContain("take out a loan");
    }
    expect(plan.actions.some((a) => a.type === "seek-qard-hassan")).toBe(true);
  });

  it("rejects a non-positive monthly payment and a negative balance", () => {
    expect(() => buildPayoffPlan([CARD], 0, "avalanche")).toThrow(RangeError);
    expect(() => buildPayoffPlan([{ ...CARD, balance: -1 }], 10000, "avalanche")).toThrow(RangeError);
  });
});
