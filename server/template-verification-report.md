# Template verification report

Generated 2026-12-10T19:35:40.486Z at commit d5440fe6, version 1.0.1.

Offline verification only. The dry-run layer proves each template creates a bot, applies its soul, and completes a turn end to end against a fake engine; it does NOT prove a live model's answer is correct, good, or complete. Live-model correctness cannot be verified offline and is never claimed here.

## Summary — 322 of 322 templates pass

| Source | Passed | Total |
| --- | ---: | ---: |
| agency | 283 | 283 |
| botdirectory | 21 | 21 |
| built-in | 18 | 18 |

| Layer | Passed | Total |
| --- | ---: | ---: |
| static | 3506 | 3506 |
| routing | 907 | 966 |
| prompt | 644 | 644 |
| dry-run | 1610 | 1610 |

No failing templates.

## Collection checks

- pass ids-unique: 322 templates, 322 unique ids
- pass counts: agency 283, botdirectory 21, total 322 (expect 283 + 21 + 18 = 322)
- pass gallery-order: agency templates lead the gallery in order

Re-run with `node --experimental-strip-types scripts/verify-templates.mts`.
