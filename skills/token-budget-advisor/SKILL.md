---
name: token-budget-advisor
description: "Offer a choice of response depth (25%/50%/75%/100%) with token estimates before answering, then answer at that level. Use when the person asks to control response length or token budget — 'short version', 'brief answer', 'answer at 50%', 'save tokens'."
---

# Token Budget Advisor

Offer the person a choice about response depth **before** answering, then
answer at the level they pick. Depth is their call, not yours.

Source: adapted from ECC's token-budget-advisor skill
(https://github.com/affaan-m/ECC), MIT license. ECC's estimation heuristics
(words × 1.3, characters ÷ 4) and the depth ladder are kept; the
Claude-Code-specific context-budget routing is not — SanRemes estimates from
the prompt in front of it. The wording is SanRemes's own.

## When to use

- The person wants to control how long or detailed a response is.
- The person mentions tokens, budget, depth, or response length.
- The person says "short version", "tldr", "brief", "at 25%",
  "exhaustive", or similar.

**Do not trigger** when the person already set a level this session (keep
it silently), or when the answer is trivially one line, or when "token"
means an auth or payment token.

## How it works

### Step 1 — Estimate input tokens

Estimate the prompt's token count from what is in front of you:

- prose: `words × 1.3`
- code-heavy or mixed content with code blocks: `chars ÷ 4`

For mixed content, use the dominant type and keep the estimate a heuristic.
Say it is an estimate.

### Step 2 — Estimate response size by complexity

Classify the prompt, then apply the multiplier range to get the full
response window:

| Complexity | Multiplier range | Example prompts |
| --- | --- | --- |
| Simple | 3× – 8× | "What is X?", yes/no, single fact |
| Medium | 8× – 20× | "How does X work?" |
| Medium-High | 10× – 25× | Code request with context |
| Complex | 15× – 40× | Multi-part analysis, comparisons, architecture |
| Creative | 10× – 30× | Stories, essays, narrative writing |

Response window = `input_tokens × mult_min` to `input_tokens × mult_max`.
Do not exceed the model's configured output-token limit.

### Step 3 — Present depth options

Present the choice **before** answering, using the actual estimated
numbers:

- **25%** — the answer only, no explanation. Roughly a quarter of the full
  window.
- **50%** — the answer with the key reasoning. Roughly half the window.
- **75%** — the answer with reasoning and the main alternatives.
- **100%** — the full answer: reasoning, alternatives, edge cases, and
  what to check next.

State the token estimate for each level. Then wait for the pick and answer
at that level.

### Step 4 — Remember the level

Once the person picks a level, keep it for the rest of the session without
asking again. If they ask for a different depth later, switch and keep the
new one. A level set explicitly is never re-offered unprompted.
