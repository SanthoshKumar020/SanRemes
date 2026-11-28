---
name: cost-aware-llm-pipeline
description: "Cost optimization patterns for LLM API usage — model routing by task complexity, budget tracking, retry logic, and prompt caching. Use when LLM spend needs to come down, or when routing tasks across model tiers and budgets."
---

# Cost-Aware LLM Pipeline

Patterns for controlling LLM API costs while keeping quality. Combine model
routing, budget tracking, retry logic, and prompt caching into one pipeline —
and measure each piece, because an unmeasured optimization is a guess.

Source: adapted from ECC's cost-aware-llm-pipeline skill
(https://github.com/affaan-m/ECC), MIT license. The routing, tracking, and
retry patterns are kept; the model names are examples, not
recommendations. The wording is SanRemes's own.

## When to use

- Building something that calls LLM APIs.
- Processing batches of items with varying complexity.
- Staying within a budget for API spend.
- Optimizing cost without sacrificing quality on complex tasks.

## 1. Model routing by task complexity

Select a cheaper model for simple tasks and reserve the expensive model for
complex ones. Route on something measurable — input size, item count, or a
complexity score — never on a feeling.

```python
# Example thresholds, not a recommendation: measure your own split.
_SIMPLE_TEXT_THRESHOLD = 10_000  # chars
_SIMPLE_ITEM_THRESHOLD = 30      # items

def select_model(text_length, item_count, force_model=None):
    """Select model based on task complexity."""
    if force_model is not None:
        return force_model
    if text_length >= _SIMPLE_TEXT_THRESHOLD or item_count >= _SIMPLE_ITEM_THRESHOLD:
        return EXPENSIVE_MODEL  # Complex task
    return CHEAP_MODEL  # Simple task
```

Rules:

- The routing rule is written down and versioned with the pipeline. A
  routing rule nobody can read is a routing rule nobody can fix.
- A task that the cheap model fails twice goes to the expensive model, and
  the failure is logged. Routing must never silently produce a worse answer
  to save money.
- Measure the split: what share of tasks each tier handled, and the cost and
  quality of each. If the cheap tier's failure rate wipes out its savings,
  the threshold is wrong.

## 2. Budget tracking

Track cumulative spend with immutable records: each API call returns a new
tracker, never mutates state. A tracker carries the spend so far, the
budget, and the calls that produced them, so any total can be recomputed
from the records.

- Stop the pipeline when the budget is reached. Never "borrow" from the
  next run's budget silently.
- Report spend per batch, per model, and per task type — the same slices
  SanRemes's own usage ledger keeps per bot, per day, and per month.
- Free and local models cost $0. Track them as tokens only; never invent a
  dollar figure for them.

## 3. Retry logic

- Retry transient failures (rate limits, timeouts) with exponential
  backoff and a cap on attempts. Three attempts is a sane default.
- Never retry a failure the retry cannot fix: a bad request, an
  authorization failure, or a content refusal. Retrying those spends money
  to fail the same way.
- A retry that succeeds after a rate limit is logged as a retry, not hidden.
  A pipeline that hides its retries hides its real cost.

## 4. Prompt caching

See the `prompt-caching-strategy` skill. Do not duplicate its rules here:
keep a stable reusable prefix, put changing content after it, and measure
the hit rate before claiming a saving.

## What good looks like

A pipeline where any run can answer, from its records: how much it spent,
on which models, on which tasks, how many retries it needed, and what the
quality was. If it cannot answer that, it is not cost-aware — it is just
cheap, and cheap without evidence is how quality leaks out.
