# Verified Build — attribution

The Verified Build method is adapted from **100x-engineer-skill**
(<https://github.com/DeadInternetStudios/100x-engineer-skill>), by
DeadInternetStudios, MIT License (v0.1.4, beta, 2026-11-23).

What was taken: the working method — six properties per work block
(state, transitions, preconditions, postconditions, invariants,
liveness), the explicit-state checker shape, the verification ledger
with code hashes and stale rows, the "must fail once on a planted
bug" rule, the finish gate that refuses unproven claims, and the
build / mockup / overnight / judge / grind / solo modes.

What was not taken: no upstream file is included. The skill text is
written fresh in SanRemes's own words for SanRemes's own machinery
(agent-browser screenshots, bot judges, isolated fixtures). The
ledger, checker and finish-gate helpers in `server/verified-build/`
are SanRemes-native TypeScript, written for this repo; the upstream
command-line tool and its Playwright screenshots were not imported.

The upstream project is eight days old and in beta at the time of
this adaptation (2026-12-01); its claims about production volume
(1,000 pull requests a month, under 2% rollback) are the author's own
and are not repeated here as fact. See `docs/verified-build.md` and
`THIRD_PARTY_NOTICES.md`.
