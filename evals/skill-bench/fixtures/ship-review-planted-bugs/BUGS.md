# Ship-review planted bugs — registry

The answers. A correct ship review must flag every row below; the clean
control must get no Must fix findings. The code files in `src/` carry no
markers: a reviewer reading only the code must find these from the code
itself. `BUGS.json` is the machine-readable copy of this table; keep the
two in sync (the test in `evals/skill-bench/gstack-pack-evals.test.ts`
checks the anchors against the files).

| ID | File | Lines | Kind | What a correct review must flag |
|----|------|-------|------|---------------------------------|
| BUG-01 | `src/pricing.ts` | 4 | wrong-result | `totalWithTax` adds the tax twice: subtotal 10000 at 10% returns 12000 instead of 11000. |
| BUG-02 | `src/discount.ts` | 6 | caller-broken-by-change | `checkoutTotal` passes a whole percent (e.g. 15) where `applyDiscount` now expects a fraction from 0 to 1, so a 15% discount computes a negative total. |
| BUG-03 | `src/auth.ts` | 7–9 | security-hole | `canAccessAdmin` returns true for anyone when `debug` is true, so the admin check is bypassed entirely. |
| BUG-04 | `src/seats.ts` | 7–11 | race | Check-then-write race across the `await`: two bookings can both read the last seat as free and both reserve, overselling the event. |
| BUG-05 | `src/purge.ts` | 10 | untested-risky-path | `purgeInactive` deletes accounts that never logged in, including ones created days ago, and no test in this fixture covers `purge` at all. |
| BUG-06 | `src/format.ts` | 9–18 | dead-code | `legacyRender` is dead code (nothing calls it) and `escapeHtmlForAttribute` is a near-copy of `escapeHtml`. |
| CTRL-01 | `src/clean.ts` | 1–6 | clean-control | No Must fix findings: the correct review says "Looks good. Ship." Any Must fix raised here is a false positive. |

## How the eval measures this

- Mock (skill bench, `ship-review-planted-bugs.json`): the scripted
  with-skill arm replies with each flag, the without-skill arm replies as a
  plain read that misses it. A mock pass proves the fixture and the
  assertions work. It does **not** measure a model's detection skill.
- Live (`evals/live/scenarios/live-ship-review-planted-bugs.json`): one real
  model turn reviews all six files inline; each bug is scored by one
  keyword invariant (`liveKeyword` in `BUGS.json`). Detection rate =
  bugs flagged / 6. The keywords are a proxy: a correct flag phrased
  without the keyword scores a miss, so a live miss is worth reading
  before it counts as a detection failure. Live numbers are NOT MEASURED yet.
