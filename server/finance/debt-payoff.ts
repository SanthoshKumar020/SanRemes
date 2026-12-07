/**
 * Debt payoff ordering and planning.
 *
 * Two orderings are offered as pure functions: avalanche (highest interest
 * rate first, which costs the least) and snowball (smallest balance first,
 * which clears debts fastest for motivation). A plan's actions are drawn
 * from a closed set of action types: there is no action that takes out a
 * new loan, because a new loan never removes debt, it only moves it.
 */
export type DebtShariaStatus = "halal" | "riba";

export interface DebtInput {
  id: string;
  name: string;
  balance: number;
  annualRatePct: number;
  minimumPayment: number;
  shariaStatus: DebtShariaStatus;
}

export type PayoffMethod = "avalanche" | "snowball";

export type PayoffActionType =
  | "pay-extra"
  | "stop-card-use"
  | "switch-to-debit"
  | "seek-qard-hassan"
  | "negotiate-bill"
  | "verify-halal-certification";

export interface PayoffAction {
  type: PayoffActionType;
  debtId?: string;
  detail: string;
}

export interface PayoffPlan {
  method: PayoffMethod;
  order: string[];
  monthsToDebtFree: number | null;
  totalInterest: number;
  totalPaid: number;
  paysOff: boolean;
  actions: PayoffAction[];
}

const MAX_MONTHS = 1200;

function checkDebt(debt: DebtInput): DebtInput {
  if (!debt.id.trim() || !debt.name.trim()) throw new RangeError("Each debt needs an id and a name.");
  for (const [field, value] of [
    ["balance", debt.balance],
    ["annualRatePct", debt.annualRatePct],
    ["minimumPayment", debt.minimumPayment],
  ] as const) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new RangeError(`Debt ${debt.id}: ${field} must be a finite number of at least 0.`);
    }
  }
  return debt;
}

export function orderDebts(debts: DebtInput[], method: PayoffMethod): DebtInput[] {
  const checked = debts.map(checkDebt);
  const sorted = [...checked];
  if (method === "avalanche") {
    sorted.sort((a, b) => b.annualRatePct - a.annualRatePct || a.balance - b.balance);
  } else {
    sorted.sort((a, b) => a.balance - b.balance || b.annualRatePct - a.annualRatePct);
  }
  return sorted;
}

export function buildPayoffPlan(debts: DebtInput[], monthlyPayment: number, method: PayoffMethod): PayoffPlan {
  if (typeof monthlyPayment !== "number" || !Number.isFinite(monthlyPayment) || monthlyPayment <= 0) {
    throw new RangeError("monthlyPayment must be a finite number greater than 0.");
  }
  const ordered = orderDebts(debts, method);
  const balances = new Map(ordered.map((debt) => [debt.id, debt.balance]));
  const totalMinimums = ordered.reduce((sum, debt) => sum + debt.minimumPayment, 0);
  const actions: PayoffAction[] = [];
  for (const debt of ordered) {
    if (debt.shariaStatus === "riba") {
      actions.push({
        type: "pay-extra",
        debtId: debt.id,
        detail: `Direct every spare rupee at ${debt.name} first under the ${method} order.`,
      });
    }
  }
  if (ordered.some((debt) => debt.shariaStatus === "riba")) {
    actions.push({
      type: "stop-card-use",
      detail: "Stop using interest-bearing cards; pay by debit or cash while balances remain.",
    });
    actions.push({
      type: "seek-qard-hassan",
      detail: "Ask family or community for an interest-free qard hassan loan to clear a balance faster, only if it can be repaid on the agreed schedule.",
    });
  }
  if (ordered.length === 0) {
    return { method, order: [], monthsToDebtFree: 0, totalInterest: 0, totalPaid: 0, paysOff: true, actions };
  }
  if (monthlyPayment < totalMinimums) {
    return { method, order: ordered.map((d) => d.id), monthsToDebtFree: null, totalInterest: 0, totalPaid: 0, paysOff: false, actions };
  }
  let totalInterest = 0;
  let totalPaid = 0;
  let months = 0;
  while (months < MAX_MONTHS) {
    let remaining = [...balances.values()].reduce((sum, balance) => sum + balance, 0);
    if (remaining <= 0) break;
    months++;
    let monthBudget = monthlyPayment;
    for (const debt of ordered) {
      const balance = balances.get(debt.id) ?? 0;
      if (balance <= 0) continue;
      const interest = (balance * debt.annualRatePct) / 100 / 12;
      totalInterest += interest;
      balances.set(debt.id, balance + interest);
    }
    for (const debt of ordered) {
      if (monthBudget <= 0) break;
      const balance = balances.get(debt.id) ?? 0;
      if (balance <= 0) continue;
      const payment = Math.min(debt.minimumPayment, balance, monthBudget);
      balances.set(debt.id, balance - payment);
      monthBudget -= payment;
      totalPaid += payment;
    }
    for (const debt of ordered) {
      if (monthBudget <= 0) break;
      const balance = balances.get(debt.id) ?? 0;
      if (balance <= 0) continue;
      const payment = Math.min(balance, monthBudget);
      balances.set(debt.id, balance - payment);
      monthBudget -= payment;
      totalPaid += payment;
    }
    remaining = [...balances.values()].reduce((sum, balance) => sum + balance, 0);
    if (remaining <= 0) break;
  }
  const paysOff = [...balances.values()].every((balance) => balance <= 0);
  return {
    method,
    order: ordered.map((debt) => debt.id),
    monthsToDebtFree: paysOff ? months : null,
    totalInterest: Math.round(totalInterest),
    totalPaid: Math.round(totalPaid),
    paysOff,
    actions,
  };
}
