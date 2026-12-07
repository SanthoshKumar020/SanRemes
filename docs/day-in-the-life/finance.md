# A day in the life: finance

How a finance lead runs the month in SanRemes: budgets, debt, and the
retirement gap, all in rupees, with a bot that does the arithmetic and a
person who makes the calls. Nothing here executes a trade, a transfer, or a
payment, and nothing here is financial advice or a fatwa — every plan the
bots produce carries that disclaimer.

## The setup

The finance work is a set of skills in the skill library, under the
**Registry** segment of the **Team** page:

| Skill | Covers |
| --- | --- |
| `finance-budget` | Monthly budget in rupees, waste, savings target |
| `finance-debt` | Debt payoff ordering and schedule |
| `finance-emergency` | Emergency fund sizing and build-up |
| `finance-networth` | Net worth tracking and milestones |
| `finance-retirement` | Retirement corpus, gap, monthly contribution |
| `finance-portfolio` | Portfolio compliance, diversification, cost, purification |
| `finance-fire` | Financial independence corpus, savings rate, years to target |
| `finance-taxes` | Indian new-regime slab tax and lawful savings |

The eight skills and the five server modules under `server/finance/` form
one System named **Personal Finance** — the wiring for it is documented in
`server/finance/WIRING.md` for the Systems feature to pick up. Until that
System is registered, build it yourself in the Team page's **Systems**
segment: one System, the finance skills above, and the output format you
want every plan in. Attach it to one chat and keep all money talk in that
chat, so the numbers never scatter across threads.

The finance modules are India-adapted: tax sections and calculations follow
Indian rules, and the portfolio skill covers purification. If a rule changes
— a budget, a slab — say so in the chat and the plan is rebuilt from the new
numbers, not patched over the old ones.

## Start of the month: the budget

1. Open the finance chat and paste the month's numbers: income, fixed
   outgoings, and last month's actuals. One message, all of it — the bot
   cannot budget from half a month.
2. Ask for the budget: "Build this month's budget, show the waste, and set
   the savings target." The `finance-budget` skill does the arithmetic; you
   set the target. A target the bot chose is a guess.
3. Ask for the two numbers that matter: "What is the emergency fund gap,
   and how many months to close it at this savings rate?" That is the
   `finance-emergency` skill, and it is the only deadline in this doc that
   compounds if you miss it.
4. Check the debt order (`finance-debt`): "List the debts in payoff order
   with the schedule." Pay in that order. Reordering by feel costs real
   money.

## Mid-month: the check-in

- **Net worth (monthly).** "Update the net worth with these balances."
  One update a month; daily updates are noise. The skill tracks milestones,
  not moods.
- **Portfolio (quarterly).** "Check compliance, diversification, and cost."
  Quarterly is enough. Rebalancing monthly trades fees for feelings.
- **Retirement and FIRE (quarterly).** "What is the retirement gap at the
  current contribution, and the years to FIRE at the current savings rate?"
  If the gap moved, the contribution moves — the target does not.

## End of the month: close it

- Ask for the close: "Close the month: actuals against budget, what
  overspent, and the savings actually made." The difference between the
  target and the actual is the next month's first decision.
- Anything the bot could not verify — a balance you did not paste, a rate
  you did not confirm — stays out of the plan, and the bot says what is
  missing. A plan built on a guessed balance is a story, not a budget.

## Spending: what the day costs

Open **Settings → AI & models → Spending**. That is the usage summary: tokens
and cost per bot, per day and per month, against the caps you set. Caps warn
at 80% and refuse new work when reached. Free and local models cost $0 and
are tracked as tokens only. Finance chats are cheap — arithmetic, not long
generations — so if the finance bot is ever the top spender, something is
retrying, and the fix is a tighter System, not a bigger cap.

## When something needs a person

- **A number looks wrong.** You are the source of truth for every balance.
  The bot computes; it never invents a balance to complete a table.
- **A decision moves money.** The bot plans. Transfers, trades, and
  payments are yours, outside the chat.
- **A card asks for a sign-in or a secret.** Secrets are never pasted in
  chat. The card collects them through the secure flow; the value is never
  written into the conversation.
