// The worked example for the Verified Build skill: split a bill with a tip
// between people, in whole cents. The model runs these real functions; the
// checker in checker.ts visits every reachable state. See
// skills/verified-build/references/example-tip-splitter.md.
import type { CheckModel } from "./checker.ts";

export interface TipState {
  billCents: number;
  people: number;
  tipPct: number;
  shares: number[] | null;
}

export function tipTotal(state: TipState): number {
  return state.billCents + Math.round((state.billCents * state.tipPct) / 100);
}

export function computeShares(state: TipState): number[] {
  const total = tipTotal(state);
  const base = Math.floor(total / state.people);
  const remainder = total - base * state.people;
  return Array.from({ length: state.people }, (_, index) => base + (index < remainder ? 1 : 0));
}

function setBill(state: TipState, billCents: number): TipState {
  return { ...state, billCents, shares: null };
}

function setPeople(state: TipState, people: number): TipState {
  return { ...state, people, shares: null };
}

function setTip(state: TipState, tipPct: number): TipState {
  return { ...state, tipPct, shares: null };
}

function compute(state: TipState): TipState {
  if (state.billCents < 1 || state.people < 1) {
    throw new Error("compute needs a bill of at least one cent and at least one person");
  }
  return { ...state, shares: computeShares(state) };
}

function computeDroppingRemainder(state: TipState): TipState {
  if (state.billCents < 1 || state.people < 1) {
    throw new Error("compute needs a bill of at least one cent and at least one person");
  }
  const total = tipTotal(state);
  const base = Math.floor(total / state.people);
  return { ...state, shares: Array.from({ length: state.people }, () => base) };
}

const INVARIANTS = [
  {
    name: "shares-keep-every-cent",
    check: (state: TipState): string | null => {
      if (state.shares === null) return null;
      const sum = state.shares.reduce((total, share) => total + share, 0);
      return sum === tipTotal(state)
        ? null
        : `shares add up to ${sum}, the bill plus tip is ${tipTotal(state)}`;
    },
  },
  {
    name: "no-negative-share",
    check: (state: TipState): string | null =>
      state.shares !== null && state.shares.some((share) => share < 0)
        ? "a share is negative"
        : null,
  },
  {
    name: "shares-differ-by-at-most-one-cent",
    check: (state: TipState): string | null => {
      if (state.shares === null || state.shares.length === 0) return null;
      const spread = Math.max(...state.shares) - Math.min(...state.shares);
      return spread <= 1 ? null : `two shares differ by ${spread} cents`;
    },
  },
];

const LIVENESS = [
  {
    name: "a-result-is-eventually-computed",
    target: (state: TipState): boolean => state.shares !== null,
    assumption: "strong fairness: every step that stays possible is eventually taken",
  },
];

function baseActions(computeApply: (state: TipState) => TipState): CheckModel<TipState>["actions"] {
  return [
    {
      name: "set-bill",
      params: [100, 101, 250],
      pre: () => true,
      apply: (state, param) => setBill(state, param as number),
    },
    {
      name: "set-people",
      params: [1, 2, 3],
      pre: () => true,
      apply: (state, param) => setPeople(state, param as number),
    },
    {
      name: "set-tip",
      params: [0, 10, 20],
      pre: () => true,
      apply: (state, param) => setTip(state, param as number),
    },
    {
      name: "compute",
      pre: (state) => state.billCents >= 1 && state.people >= 1,
      apply: (state) => computeApply(state),
      post: (before, _param, after) => {
        if (after.shares === null) return "compute left no result";
        if (after.shares.length !== before.people) {
          return `compute left ${after.shares.length} shares for ${before.people} people`;
        }
        const sum = after.shares.reduce((total, share) => total + share, 0);
        return sum === tipTotal(before)
          ? null
          : `after compute the shares add up to ${sum}, the bill plus tip is ${tipTotal(before)}`;
      },
    },
  ];
}

export function tipSplitterModel(): CheckModel<TipState> {
  return {
    initial: { billCents: 0, people: 0, tipPct: 0, shares: null },
    actions: baseActions(compute),
    invariants: INVARIANTS,
    liveness: LIVENESS,
  };
}

export function buggyTipSplitterModel(): CheckModel<TipState> {
  return {
    initial: { billCents: 0, people: 0, tipPct: 0, shares: null },
    actions: baseActions(computeDroppingRemainder),
    invariants: INVARIANTS,
    liveness: LIVENESS,
  };
}
