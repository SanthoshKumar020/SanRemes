# Worked example: a tip splitter

One small block, done the whole way. The running code lives in
`server/verified-build/tip-splitter.ts`; the checker that runs it lives
in `server/verified-build/checker.ts`. Run it with the tests in
`server/verified-build/verified-build.test.ts`.

## The block

Split a bill with a tip between people, in whole cents. The functions
are `setBill`, `setPeople`, `setTip` and `compute`. The state is a bill
in cents, a number of people, a tip percent, and either no result yet
or one share per person.

## The six properties

| Ask | Property |
|-----|----------|
| State | a bill in cents, a number of people, a tip percent, and either no result yet or one share per person |
| Transitions | set the bill, set the people, set the tip, compute |
| Preconditions | compute needs a bill of at least one cent and at least one person |
| Postconditions | after compute, the shares add up to the bill plus the tip, one share per person |
| Invariants | no share is negative, and two shares never differ by more than one cent |
| Liveness | from any state with a valid bill and people, a result is eventually computed, if the caller keeps asking |

Each one can be false. "Shares add up to the bill plus the tip, to the
cent" is a property; "money is handled correctly" is not.

## The checker model

The model tries the bill at 100, 101 and 250 cents, people at 1, 2 and
3, and the tip at 0, 10 and 20 percent. `compute` shares the total
(bill plus tip) by largest remainder: every share gets the whole-cent
base, and the leftover cents go one each to the first shares. The
checker visits every reachable state — 75 of them — and checks the
invariants on each, runs the real `compute` on every allowed and every
refused case, and checks each postcondition on every step it finds.
The result is exhaustive: no violation, and the liveness line is
decided under strong fairness (every step that stays possible is
eventually taken).

## The ledger row

One row per property. The row for the sum invariant, in
`verify/ledger.tsv` form:

```tsv
tip-shares-sum	invariant	Shares add up to the bill plus the tip, to the cent	server/verified-build/tip-splitter.ts	<sha256 of the file>	pnpm vitest run server/verified-build/verified-build.test.ts	exhaustive	verify/red/tip-shares-sum.txt	holds	2026-12-01	38a6baaf
```

The `red` column holds the failing run on a planted bug. Without it
the row is unproven, however green the check is.

## The planted bug

Change `compute` so every share gets the base and the leftover cents
are dropped. Run the checker on a throwaway copy. It fails:

```text
FAIL inv:shares-keep-every-cent. The shares add up to 99, the bill plus tip is 100. Steps: set-bill(100), set-people(3), compute
```

Three steps, and the shortest list that gets there. That is what a
check that works looks like: it names the defect and the steps. If the
check stays green after you plant the bug, it checks nothing — fix the
check, not the defect.

## What a pass means here

Exhaustive over 75 states, 4 steps, 3 invariants, 1 liveness line.
The pass covers the model and the real `compute` the guard and post
checks ran. It does not cover what the model leaves out: concurrent
callers, the clock, the network, tip percents outside 0–20, bills
above 250 cents. Those go in the assumptions, and the report says the
level instead of the word "verified".
