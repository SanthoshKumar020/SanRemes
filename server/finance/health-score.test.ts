import { describe, expect, it } from "vitest";

import {
  computeHealthScore,
  gradeForScore,
  HEALTH_CATEGORY_IDS,
  NON_COMPLIANT_INVESTMENT_SCORE_CAP,
  type CategoryInput,
} from "./health-score.ts";

function inputs(scores: Record<string, number>): CategoryInput[] {
  return HEALTH_CATEGORY_IDS.map((id) => ({
    id,
    score: scores[id] ?? 80,
    subScores: { overall: scores[id] ?? 80 },
  }));
}

describe("gradeForScore", () => {
  it.each([
    [100, "A+"],
    [85, "A+"],
    [84, "A"],
    [70, "A"],
    [69, "B"],
    [55, "B"],
    [54, "C"],
    [40, "C"],
    [39, "D"],
    [25, "D"],
    [24, "F"],
    [0, "F"],
  ] as const)("grades %s as %s", (score, grade) => {
    expect(gradeForScore(score)).toBe(grade);
  });
});

describe("computeHealthScore", () => {
  it("averages five equal-weighted categories into the composite", () => {
    const result = computeHealthScore(inputs({ cashflow: 80, debt: 60, investments: 70, retirement: 90, protection: 50 }));
    expect(result.composite).toBe(70);
    expect(result.grade).toBe("A");
    expect(result.shariaGateTriggered).toBe(false);
    expect(result.categories).toHaveLength(5);
    expect(result.disclaimer).toContain("not financial advice");
  });

  it("gives a perfect score when every category is 100", () => {
    const result = computeHealthScore(inputs({}));
    expect(result.composite).toBe(80);
    const perfect = computeHealthScore(
      HEALTH_CATEGORY_IDS.map((id) => ({ id, score: 100, subScores: { overall: 100 } })),
    );
    expect(perfect.composite).toBe(100);
    expect(perfect.grade).toBe("A+");
  });

  it("caps the investment score and flags the gate when holdings are non-compliant", () => {
    const result = computeHealthScore(inputs({ investments: 90 }), { nonCompliantInvestments: true });
    const investments = result.categories.find((c) => c.id === "investments");
    expect(investments?.score).toBe(NON_COMPLIANT_INVESTMENT_SCORE_CAP);
    expect(result.shariaGateTriggered).toBe(true);
    expect(investments?.gaps[0]).toContain("Non-compliant holdings");
    expect(result.composite).toBeLessThan(80);
  });

  it("does not cap the investment score when holdings are compliant", () => {
    const result = computeHealthScore(inputs({ investments: 90 }), { nonCompliantInvestments: false });
    expect(result.categories.find((c) => c.id === "investments")?.score).toBe(90);
  });

  it("rejects a missing category, a duplicate, or an out-of-range score", () => {
    const missing = inputs({});
    missing.pop();
    expect(() => computeHealthScore(missing)).toThrow(RangeError);
    const duplicate = inputs({});
    duplicate[1] = { ...duplicate[0]! };
    expect(() => computeHealthScore(duplicate)).toThrow(RangeError);
    expect(() =>
      computeHealthScore(inputs({ cashflow: 101 })),
    ).toThrow(RangeError);
    expect(() =>
      computeHealthScore(inputs({ debt: -1 })),
    ).toThrow(RangeError);
  });

  it("does not mutate its inputs", () => {
    const list = inputs({ investments: 90 });
    computeHealthScore(list, { nonCompliantInvestments: true });
    expect(list.find((c) => c.id === "investments")?.score).toBe(90);
  });
});
