/**
 * Financial Health Score engine.
 *
 * A 0-100 score across five categories, each weighted 20%, with a composite
 * score and a grade band. The five categories and their weights follow the
 * structure of the source finance pack's scoring methodology; all wording
 * here is original. The investment category carries a Sharia gate: when any
 * holding is non-compliant, that category's score is capped before the
 * composite is computed.
 */
export type HealthCategoryId = "cashflow" | "debt" | "investments" | "retirement" | "protection";

export type HealthGrade = "A+" | "A" | "B" | "C" | "D" | "F";

export const HEALTH_CATEGORY_WEIGHTS: Record<HealthCategoryId, number> = {
  cashflow: 0.2,
  debt: 0.2,
  investments: 0.2,
  retirement: 0.2,
  protection: 0.2,
};

export const HEALTH_CATEGORY_LABELS: Record<HealthCategoryId, string> = {
  cashflow: "Cash flow and budgeting",
  debt: "Debt",
  investments: "Investment strategy",
  retirement: "Retirement readiness",
  protection: "Financial protection",
};

export const HEALTH_CATEGORY_IDS: HealthCategoryId[] = ["cashflow", "debt", "investments", "retirement", "protection"];

/**
 * A non-compliant investment score is capped at this value before the
 * composite is computed, so compliance gaps are fixed before optimisation.
 */
export const NON_COMPLIANT_INVESTMENT_SCORE_CAP = 50;

export interface PriorityAction {
  action: string;
  impact: string;
  effort: "low" | "medium" | "high";
  timeline: "this_week" | "this_month" | "this_quarter";
}

export interface CategoryInput {
  id: HealthCategoryId;
  score: number;
  subScores: Record<string, number>;
  strengths?: string[];
  gaps?: string[];
  priorityActions?: PriorityAction[];
}

export interface CategoryScore {
  id: HealthCategoryId;
  label: string;
  score: number;
  weight: number;
  grade: HealthGrade;
  subScores: Record<string, number>;
  strengths: string[];
  gaps: string[];
  priorityActions: PriorityAction[];
}

export interface HealthScoreResult {
  categories: CategoryScore[];
  composite: number;
  grade: HealthGrade;
  shariaGateTriggered: boolean;
  disclaimer: string;
}

export const HEALTH_SCORE_DISCLAIMER =
  "For educational purposes only. This score is not financial advice and not a fatwa. " +
  "Consult a qualified Sharia advisor and a licensed financial advisor before making financial decisions.";

export function gradeForScore(score: number): HealthGrade {
  if (score >= 85) return "A+";
  if (score >= 70) return "A";
  if (score >= 55) return "B";
  if (score >= 40) return "C";
  if (score >= 25) return "D";
  return "F";
}

function checkScore(value: number, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new RangeError(`${field} must be a number between 0 and 100.`);
  }
  return value;
}

export function computeHealthScore(
  inputs: CategoryInput[],
  options?: { nonCompliantInvestments?: boolean },
): HealthScoreResult {
  if (inputs.length !== HEALTH_CATEGORY_IDS.length) {
    throw new RangeError(`Exactly ${HEALTH_CATEGORY_IDS.length} category scores are required.`);
  }
  const seen = new Set<HealthCategoryId>();
  for (const input of inputs) {
    if (seen.has(input.id)) throw new RangeError(`Duplicate category score: ${input.id}.`);
    seen.add(input.id);
  }
  for (const id of HEALTH_CATEGORY_IDS) {
    if (!seen.has(id)) throw new RangeError(`Missing category score: ${id}.`);
  }
  const shariaGateTriggered = options?.nonCompliantInvestments === true;
  const categories: CategoryScore[] = inputs.map((input) => {
    const score = checkScore(input.score, `score for ${input.id}`);
    for (const [name, sub] of Object.entries(input.subScores)) {
      checkScore(sub, `sub-score ${name} for ${input.id}`);
    }
    const gated =
      shariaGateTriggered && input.id === "investments"
        ? Math.min(score, NON_COMPLIANT_INVESTMENT_SCORE_CAP)
        : score;
    const gaps = [...(input.gaps ?? [])];
    if (shariaGateTriggered && input.id === "investments") {
      gaps.unshift("Non-compliant holdings are present. Remediate compliance before optimising anything else.");
    }
    return {
      id: input.id,
      label: HEALTH_CATEGORY_LABELS[input.id],
      score: gated,
      weight: HEALTH_CATEGORY_WEIGHTS[input.id],
      grade: gradeForScore(gated),
      subScores: { ...input.subScores },
      strengths: [...(input.strengths ?? [])],
      gaps,
      priorityActions: [...(input.priorityActions ?? [])],
    };
  });
  const composite = Math.round(
    categories.reduce((sum, category) => sum + category.score * category.weight, 0),
  );
  return {
    categories,
    composite,
    grade: gradeForScore(composite),
    shariaGateTriggered,
    disclaimer: HEALTH_SCORE_DISCLAIMER,
  };
}

/**
 * Output contract shared by the five scoring subagents. Each subagent
 * returns one of these shapes; the orchestrator merges them through
 * computeHealthScore.
 */
export interface SubagentScoreBase {
  agent: string;
  weight: number;
  score: number;
  grade: HealthGrade;
  strengths: string[];
  gaps: string[];
  priorityActions: PriorityAction[];
  narrative: string;
  disclaimer: string;
}

export interface CashflowSubagentScore extends SubagentScoreBase {
  agent: "finance-cashflow";
  subScores: {
    incomeStability: number;
    expenseDiscipline: number;
    savingsRate: number;
    budgetAdherence: number;
    discretionaryOptimisation: number;
  };
  keyMetrics: {
    monthlyNetIncome: number;
    monthlyExpenses: number;
    monthlySurplus: number;
    savingsRatePct: number;
    housingRatioPct: number;
  };
}

export interface DebtSubagentScore extends SubagentScoreBase {
  agent: "finance-debt";
  subScores: {
    debtToIncome: number;
    ribaExposure: number;
    payoffTrajectory: number;
    creditUtilisation: number;
    debtMixQuality: number;
  };
  keyMetrics: {
    totalDebt: number;
    monthlyMinimumPayment: number;
    debtToIncomePct: number;
    weightedAvgRatePct: number;
    creditUtilisationPct: number;
  };
}

export interface InvestmentSubagentScore extends SubagentScoreBase {
  agent: "finance-investments";
  subScores: {
    shariaCompliance: number;
    valueQuality: number;
    diversification: number;
    costDiscipline: number;
    purification: number;
  };
  keyMetrics: {
    totalInvested: number;
    nonCompliantPct: number;
    impureIncomeToPurify: number;
  };
}

export interface RetirementSubagentScore extends SubagentScoreBase {
  agent: "finance-retirement";
  subScores: {
    contributionRate: number;
    projectedAdequacy: number;
    halalVehicleUse: number;
    catchUpProgress: number;
    withdrawalReadiness: number;
  };
  keyMetrics: {
    currentAge: number;
    targetRetirementAge: number;
    monthlyContribution: number;
    projectedCorpus: number;
    requiredCorpus: number;
  };
}

export interface ProtectionSubagentScore extends SubagentScoreBase {
  agent: "finance-protection";
  subScores: {
    emergencyFund: number;
    takafulCoverage: number;
    estatePlanning: number;
    incomeProtection: number;
    riskBuffer: number;
  };
  keyMetrics: {
    emergencyFundMonths: number;
    takafulCoverMonths: number;
    hasWasiyyah: boolean;
  };
}

export type SubagentScore =
  | CashflowSubagentScore
  | DebtSubagentScore
  | InvestmentSubagentScore
  | RetirementSubagentScore
  | ProtectionSubagentScore;
