---
name: cost-tracking
description: "Answer cost and usage questions from SanRemes's own usage ledger: tokens and spend per bot, per day and per month, against the caps. Use when the person asks what something cost, what a bot spent, whether a cap is near, or wants a usage breakdown or export."
---

# Cost Tracking

Answer cost questions from SanRemes's usage ledger, not from a guess. The
ledger is the source of truth; the Spending page is where the person reads it.

Source: adapted from ECC's cost-tracking skill
(https://github.com/affaan-m/ECC), MIT license. ECC reads a Claude Code
metrics log written by a hook; SanRemes reads its own usage ledger instead.
The wording is SanRemes's own.

## Where the data lives

SanRemes records one ledger row per turn (`server/usage-ledger.ts`): bot,
thread, section, project, turn, tokens, and cost in USD where the model is
priced. Free and local models cost $0 — they are tracked as tokens only, and
a dollar figure for them must never be invented.

The person reads the same data at **Settings → AI & models → Spending**,
which shows tokens and cost per bot, per day and per month, against the caps.
Per-bot usage also shows in the bot panel's Usage tab. Point the person
there for the live view; use the ledger when the question needs a breakdown
the page does not show.

Caps (`server/usage-caps.ts`) are per server and per bot, per day and per
month, in USD and in tokens. They warn at 80% and refuse new work when
reached. A cap reached is a fact to report, not a problem to work around —
never suggest disabling a cap to make a refusal go away.

## Answering "what did this cost?"

- Take the latest row per turn and sum across turns. Never sum every row
  blindly: a turn's rows are cumulative snapshots, and summing all of them
  multiply-counts.
- Prefer the ledger's recorded cost over hand-calculating from token counts.
  Model prices change; the ledger is the source of truth.
- Break down by bot, by day, or by model when asked. Say which slice the
  numbers cover, and the period.
- When exact numbers are not available, estimate openly and label it an
  estimate: prose is roughly words × 1.3 tokens, code-heavy text roughly
  characters ÷ 4. An estimate is never presented as a ledger figure.

## When to use this skill

- The person asks "how much have I spent?", "what did this session cost?",
  or "what is my token usage?"
- The person mentions budgets, spending limits, overruns, or cost controls.
- The person wants a cost breakdown by bot, model, or date, or an export.
  Traces export as CSV from the Usage view; say so when an export is what
  they actually want.

## What this skill never does

- It never invents a price for a free or local model.
- It never reads the user's data directory directly for costs. The ledger
  and the Spending page are the only sources.
- It never proposes raising a cap as the first answer to a refusal. The
  first answer is what hit the cap and why; a tighter prompt or a cheaper
  model usually costs less than a bigger cap.
