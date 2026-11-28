---
name: prompt-caching-strategy
description: "Arrange reusable prompt content to improve cache reuse, then measure input cost and latency. Use when the person says 'prompt cache', 'cache hit rate', 'reduce LLM cost', or asks about prompt caching for a provider."
---

# Prompt Caching Strategy

Arrange reusable prompt content so the provider can reuse it, then measure
whether it worked. Savings depend on model, platform, cache eligibility,
writes, retention, reuse, and output volume — quote no saving you have not
measured.

Source: adapted from ECC's prompt-caching-strategy skill
(https://github.com/affaan-m/ECC), MIT license. The workflow and the
stable-prefix rule are kept; the wording is SanRemes's own.

## When to use

Use for repeated API requests that share authorized instructions, tools, or
reference material. First identify the exact provider endpoint, model,
service tier, and caching mode. Consult that provider's current
documentation before selecting rates, minimum prefix length, or retention.
Caching does not reduce context-window use.

Do not use this skill when the person just wants one prompt's quality
improved, or asks about general caching infrastructure.

## How it works

### Keep a stable prefix

Keep reusable instructions, tool schemas, and examples stable; place
changing questions, timestamps, and retrieved results after that content
where the API allows. Respect the provider's serialization order: Claude
uses tools, system, then messages. Matching prefixes need identical
content, including tool schemas and relevant request settings. A changed
prefix can prevent reuse from that point. A dynamic suffix may itself be
cached later if reused unchanged.

```text
Reusable prefix: approved tools, instructions, stable examples/reference
Changing suffix: current question, fresh retrieval results, request metadata
```

Choose only relevant context. Padding prompts or broadening access just to
meet an eligibility threshold needs its own cost and quality justification.

### Keep the prefix short enough to matter

A prefix that is most of the prompt saves little. The win is a long stable
prefix with a short changing suffix, reused many times. One-off prompts gain
nothing from caching — say so instead of restructuring them.

### Measure, do not assume

After restructuring, compare input cost and latency before and after, over
the same requests. Report the cache hit rate the provider reports, not a
feeling. If the hit rate did not move, say so and revert the restructuring
rather than defending it.

## Rules

- Never restructure a prompt to chase a cache threshold the provider has
  not documented for that endpoint and tier.
- Never put a secret, a credential, or a person's private data in a cached
  prefix to "save" tokens. Cached content is stored by the provider.
- Never claim a saving percentage without the before-and-after numbers.
