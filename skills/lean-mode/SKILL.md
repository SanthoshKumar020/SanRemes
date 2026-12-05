---
name: lean-mode
description: "Run a subagent job on the cheapest model first under a dollar cap, escalate to the strong model only when the cheap run fails, and receipt the real cost. Use when the person asks for a cheap run, a cost-capped job, or what a job actually cost."
---

# Lean Mode

Cheap first, strong only when needed, and the receipt tells the truth about
what it cost.

Source: adapted from the Hermes lean-mode plugin pattern
(`aoyamari/hermes-lean-mode`), MIT license. The pattern is the idea only —
cheap-model subagent, dollar cap, auto-escalation, honest cost receipt. The
code is SanRemes's own (`server/lean-mode.ts`).

## The rule

1. Every lean run starts on the cheap model: the first preferred free model
   from the free-model chain (`server/drivers/openrouter-free.ts`).
2. The run has a dollar cap, set by the person. Cheap cost plus strong cost
   together must stay under it.
3. A failed cheap run escalates to the strong model exactly once — the bot's
   normal model, named in the run — and only when the cap still allows it.
4. A run whose cost would pass the cap is refused before the call, not after.
   A refusal is receipted like any other outcome.

## The receipt

Every run writes one receipt to `lean-mode-receipts.jsonl`: run id, task,
models tried, whether it escalated, whether it was refused over the cap,
tokens in and out, cost in USD, and wall time. The receipt is the answer to
"what did this cost?" — read it, do not re-estimate from token counts.

## What a receipt never does

- It never invents a price. When a model call reports no cost — free and
  local models report none — the receipt records cost as unpriced, not $0
  dressed up as a measurement and never a guessed figure.
- It never hides an escalation. An escalated run says so, with both models
  named and the combined cost.
- It never spends past the cap to finish a job. When the cap is reached the
  run stops and says so; raising the cap is the person's call, not the
  agent's.

## When to use this skill

- The person asks for a cheap run, a low-cost run, or a run under a dollar cap.
- A subagent job failed on the cheap model and the person asks whether to
  retry it on the strong model.
- The person asks what a lean run cost, or whether it stayed under the cap.

## What this skill never does

- It never rebuilds the free-tier mode. One-click Copilot Free
  (`src/lib/copilot-free.ts`) is the free-tier switch; lean mode is the
  capped cheap-first run built on top of the free-model chain.
- It never picks the strong model by itself. The strong model is the bot's
  configured model, or one the person names.
- It never runs a live model call to prove the pattern. Fixtures in
  `server/lean-mode.test.ts` are the proof; a live run needs the person's
  explicit go-ahead and a cap they set.
