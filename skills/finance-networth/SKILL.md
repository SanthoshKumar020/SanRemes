---
name: finance-networth
description: "Track net worth in rupees: list what the person owns and owes, watch it move over time, and set milestones. Use when the person asks what they are worth, how to track wealth, or whether they are making progress."
---

# Net worth

Track net worth: everything owned minus everything owed. One number, updated on a schedule, tells the person whether they are moving forward. This skill gives education, not advice: it never moves money, never opens accounts, and never executes a payment or transfer.

## What to ask for

- Assets: bank balances, fixed deposits, mutual fund and equity holdings, EPF and PPF balances, gold, property at a realistic sale value, any business value
- Liabilities: every loan and card balance, including informal family loans
- Monthly income and savings, so the change between readings can be explained
- The Zakat anniversary date, if the person observes one

## How to build it

1. List assets at values that could actually be realised, not purchase prices or hopeful ones. A property counts at a conservative sale value, not what was paid for it.
2. List every liability, including interest-free family loans. Net worth is assets minus liabilities.
3. Record the reading with a date, and repeat on the same day each month or quarter. A single reading says little; the direction over six readings says a lot.
4. Explain each change: savings added, debt repaid, market movement, a large expense. If net worth fell while income was steady, find where the money went.
5. Set milestones in rupees, not percentages: first Rs 1 lakh, then Rs 5 lakh, then Rs 10 lakh, then the next round figure the person names. Each milestone gets a date to aim for.
6. Keep Zakat visible: when zakatable wealth stays above nisab for a lunar year, Zakat of 2.5% falls due. The `finance-zakat` engine computes it; the nisab figure comes from the person or their advisor.

## Halal layer

Interest-bearing assets are flagged, not hidden: a fixed deposit or bond pays interest, which is impermissible to keep. Impure income is donated in full as purification. Holdings are screened for haram industries and for interest-bearing debt and impure income against the thresholds the person's advisor uses. Check with a Sharia advisor when unsure whether a holding is compliant.

## What the answer holds

- A table of assets and liabilities with a net worth total, in rupees
- The change since the last reading, with the reason for it
- The next milestone and the monthly saving needed to reach it by the target date
- The Zakat position: whether wealth is above nisab and what falls due

## What this skill never does

- It never executes trades, transfers, or payments, and never moves money between accounts.
- It never values assets at inflated prices to make the number look better.
- It never recommends borrowing to raise net worth on paper.

This skill is for education only. It is not financial advice and not a fatwa. Consult a qualified Sharia advisor and a licensed financial advisor before making financial decisions.
