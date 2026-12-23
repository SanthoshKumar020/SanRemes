# Bounded self-improvement

SanRemes can learn from how it is used and propose small improvements to
itself: playbook lessons for bots, prompt tweaks, UI ordering/copy, and
feature flags. This is deliberately **bounded** — it is not AGI, not
recursive self-improvement, and the app never rewrites its own code. Every
change is declarative data that passes validation, an eval gate, and (for
anything originating outside the owner's own actions) human approval, and
every applied change can be rolled back.

## The loop

1. **Observe** — allowlisted metric events (`task_success`,
   `task_correction`, `connector_fail`, `ui_rage_click`, `ui_dead_click`,
   `flow_abandon`, `milestone`, `thumbs_down`) are logged locally. Events
   carry only an event name, timestamp, optional bot/connector ids, an error
   class, a duration bucket, and the app version. There is no field that can
   carry message content, and the validator rejects unknown keys.
2. **Reflect** — a rule-based reflector (optionally assisted by an LLM over
   the metric *summary* only) turns repeated patterns into pending
   proposals: e.g. three failures from one connector becomes a proposed
   playbook lesson. Proposals never apply themselves.
3. **Evaluate** — `evaluateProposal` runs schema validation plus banned
   content checks (scripts, `javascript:`/`data:text/html` URLs, embedded
   secrets, prompt-injection phrasing such as instruction overrides or
   credential exfiltration). A seed golden set regression-tests the gate.
4. **Approve** — the owner approves or rejects each proposal
   (`POST /api/improvement/proposals/:id/approve|reject`). Approval re-runs
   the eval gate; a failing proposal cannot be approved into effect.
5. **Apply** — approved playbook bullets are injected into bot system
   prompts (capped, subordinate to system rules and the owner's
   instructions). Approved UI/config proposals become the current config
   bundle; the previous bundle is kept as last-known-good.
6. **Roll back** — `POST /api/improvement/config/rollback` restores the
   last-known-good bundle. `shouldRollback` decides automatically when the
   post-apply bad-event rate is clearly worse than baseline.

## Privacy tiers

Default is **tier 0: local only**. Nothing leaves the machine.

| Tier | What leaves the machine |
|---|---|
| 0 | Nothing. Events, playbook, proposals, and config stay in `~/.sanremes/improvement/`. |
| 1 | Metrics-only events (the allowlisted fields above) to the configured ingest URL. |
| 2 | Tier 1 plus improvement proposals shared for review. Still no content. |

Set the tier with `PUT /api/improvement/settings` (`{"tier": 1}`), together
with `configUrl` / `ingestUrl` if you run the optional hosted service
(`rsi-service/`). URLs must be https (http only for localhost).

## Remote config bundles

A bundle is declarative JSON: `bundleVersion`, `minAppVersion`, `cohort`,
`expiresAt`, optional `canaryPercent`, `prompts`, `playbooks`, `ui`
(home order, hidden sections, density, copy), and boolean `flags`. The
validator rejects unknown keys, oversized bundles, and any script/HTML/
secret/injection content — a bundle cannot carry code.

The client polls the configured URL (`SANREMES_RSI_CONFIG_URL` or settings)
with ETag revalidation and applies a bundle only if **all** gates pass:
schema, expiry, minimum app version, deterministic canary
(`sha256(installId:cohort) % 100 < canaryPercent`), the eval gate, and —
when `SANREMES_RSI_PUBLIC_KEY` is pinned — an Ed25519 signature over the
canonical bundle bytes. Without a pinned key, https transport is the only
integrity and the bundle is marked `unsignedDev`. Any failure leaves the
current bundle untouched; an expired bundle falls back to the local
current/last-known-good bundle.

## Local files

Under `~/.sanremes/improvement/` (override with `SANREMES_RSI_DIR`):
`settings.json` (tier, URLs, install id), `events.jsonl` (capped and
rotated), `playbook.json`, `proposals.json`, `config-current.json`,
`config-last-known-good.json`. Writes are atomic.

## API summary

All routes are owner/admin-only, like Telegram settings.

- `GET|PUT /api/improvement/settings`
- `POST /api/improvement/events`, `GET /api/improvement/events/summary`
- `GET|POST|PATCH|DELETE /api/improvement/playbook[/:id]`
- `POST /api/improvement/reflect`
- `GET|POST /api/improvement/proposals`, `POST /api/improvement/proposals/:id/approve|reject`
- `GET /api/improvement/config`, `POST /api/improvement/config/poll`,
  `POST /api/improvement/config/rollback`

## Cost caps

Proposals per reflection, playbook prompt characters, bundle bytes, events
per batch, and config poll interval are all hard-capped in
`server/rsi/eval.ts` (`COST_CAPS`) and `shared/rsi.ts` (`RSI_CAPS`), so the
loop cannot grow prompt size or spend without bound.
