# Personal Finance System — wiring

How the Systems feature (`server/systems/`, built by another agent) should
reference this Personal Finance System. This file is a wiring note only; it
changes no code and the Systems feature owns its own files.

## What this System is

One System named **Personal Finance**, built from eight skills and five
server modules under `server/finance/`. Everything here is educational:
no skill and no module executes trades, transfers, or payments, and every
skill and every plan output carries the not-financial-advice / not-a-fatwa
disclaimer.

## Skills (the library)

Skill directories under `skills/` are the skill library: they are discovered
automatically by `loadBundledSkills` in `server/skill-library.ts`, so the
Systems feature needs no registration step and no new import to list them.
Reference them by manifest id:

| Skill id | Covers |
| --- | --- |
| `finance-budget` | Monthly budget in rupees, waste, savings target |
| `finance-debt` | Debt payoff ordering and schedule |
| `finance-emergency` | Emergency fund sizing and build-up |
| `finance-networth` | Net worth tracking and milestones |
| `finance-retirement` | Retirement corpus, gap, monthly contribution |
| `finance-portfolio` | Portfolio compliance, diversification, cost, purification |
| `finance-fire` | Financial independence corpus, savings rate, years to target |
| `finance-taxes` | Indian new-regime slab tax and lawful savings |

A System definition should attach all eight skills to the Personal Finance
System, with `finance-budget` and `finance-debt` first: budgeting and debt
are the entry points for most people, and the debt skill carries the hard
rule that a new loan is never taken to repay an existing debt.

## Scoring engine

`server/finance/health-score.ts` is the Financial Health Score engine:

- `computeHealthScore(inputs, options?)` takes five `CategoryInput` values
  (one per category id: `cashflow`, `debt`, `investments`, `retirement`,
  `protection`), each 0-100 with sub-scores, and returns the composite
  0-100 score, the grade (`A+` 85-100, `A` 70-84, `B` 55-69, `C` 40-54,
  `D` 25-39, `F` 0-24), and the per-category breakdown.
- The five subagent output contracts (`CashflowSubagentScore`,
  `DebtSubagentScore`, `InvestmentSubagentScore`,
  `RetirementSubagentScore`, `ProtectionSubagentScore`) are the JSON shapes
  the five scoring subagents return; the System's orchestrator merges them
  through `computeHealthScore`.
- Pass `{ nonCompliantInvestments: true }` when any holding is
  non-compliant: the investment category is capped at 50 before the
  composite is computed, and the result flags `shariaGateTriggered`.

## Supporting modules

- `server/finance/zakat.ts` — `calculateZakat({ zakatableWealth, nisab, impureIncome?, lunarYearPassed? })`.
  Zakat is 2.5% of zakatable wealth above nisab. Nisab is a caller-supplied
  rupee amount; no gold or silver price is hardcoded. Impure income is
  purified by donating it in full and is never counted as income.
- `server/finance/debt-payoff.ts` — `orderDebts(debts, "avalanche" | "snowball")`
  and `buildPayoffPlan(debts, monthlyPayment, method)`. The plan's actions
  come from a closed set of action types with no new-loan action in it.
- `server/finance/india-tax.ts` — `computeNewRegimeTax(taxableIncome)` for
  FY 2026-27 new-regime slabs only. No rebate, surcharge, cess, deduction,
  or old-regime comparison is applied; the result carries a verify-at-filing
  note.
- `server/finance/pdf-plan.ts` — `buildFinancePlanDocument(input)` returns
  a filegen document (summary, health score, category breakdown, priority
  actions, Zakat where supplied, disclaimer); `buildFinancePlanPdf(input)`
  renders it through the existing filegen PDF path. No new PDF engine.

## Halal layer

The halal layer is part of this System, labelled as such in every skill:
no interest earned or paid, no haram industries, interest-bearing debt
below 33%, impure income below 5%, Zakat 2.5%, takaful instead of
conventional insurance, sukuk instead of bonds. India adaptation: Sharia-
compliant equity mutual funds exist in India and one Shariah index ETF is
listed; India has no Islamic bank, no halal fixed deposit, and no retail
sukuk market, so sukuk availability in India is limited. Where a product's
status is uncertain, the skills say "check with a Sharia advisor" instead
of asserting it exists.

## What the Systems feature should not do

- Do not copy skill text into the System definition; reference the skill ids
  and let the library load the instructions.
- Do not add a trade, transfer, or payment capability to this System.
- Do not hardcode a nisab amount, a gold or silver price, or a tax slab;
  pass nisab in from the person and read slabs from `india-tax.ts`.
- Do not present the score, the tax figure, or the Zakat figure without the
  disclaimer that travels with them.
