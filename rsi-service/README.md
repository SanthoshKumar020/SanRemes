# SanRemes improvement service (rsi-service)

The optional hosted half of SanRemes's bounded self-improvement loop. It is
**not** AGI or recursive self-modification: it receives allowlisted metrics,
serves declarative config bundles, and holds proposals for human review.
Nothing here executes code, and no endpoint accepts user content.

## Endpoints

| Route | Auth | Purpose |
|---|---|---|
| `POST /api/ingest` | none (rate-limited) | Metrics-only events; unknown/content keys rejected |
| `GET /api/config` | none | Current config bundle with ETag; canary selection is deterministic on the client |
| `POST /api/proposals` | none (rate-limited) | Submit a playbook/config/ui proposal for review |
| `GET /api/proposals` | `RSI_ADMIN_TOKEN` | List proposals + metric summary |
| `POST /api/proposals?action=approve\|reject&id=…` | `RSI_ADMIN_TOKEN` | Decide a proposal |
| `GET /admin` | token entered in page | Review UI |

Approving a proposal does not ship it. Shipping means publishing a new
bundle (higher `bundleVersion`) via `RSI_CONFIG_BUNDLE_JSON` or `config.json`,
ideally Ed25519-signed so clients with `SANREMES_RSI_PUBLIC_KEY` pinned can
verify it. Clients validate schema, signature, expiry, canary, and an eval
gate before applying, and keep a last-known-good bundle for rollback.

## Deploy (Vercel)

Not deployed by default. To deploy your own:

1. `cd rsi-service && npx vercel` (or import this folder in the Vercel dashboard).
2. Set environment variables:
   - `RSI_ADMIN_TOKEN` — long random string; required for proposal review.
   - `RSI_CONFIG_BUNDLE_JSON` — the bundle JSON to serve (see `config.example.json`),
     or commit a `config.json` next to `package.json`.
   - Optional `RSI_KV_URL` / `RSI_DATABASE_URL` — see storage note below.
3. Point clients at it: in SanRemes, `PUT /api/improvement/settings` with
   `{"tier": 1, "configUrl": "https://<deployment>/api/config", "ingestUrl": "https://<deployment>/api/ingest"}`,
   or set `SANREMES_RSI_CONFIG_URL` / `SANREMES_RSI_INGEST_URL`.

## Storage note

Events and proposals live in an in-memory ring buffer. Serverless instances
are ephemeral and not shared, so this is a starter, not a database. For
durable storage, provision Vercel KV or Neon Postgres, set `RSI_KV_URL` or
`RSI_DATABASE_URL`, and swap the `state` writes in `api/_lib.js` callers for
KV/DB writes. The validation layer does not change.

## Signing bundles

Generate an Ed25519 keypair, sign the canonical bundle JSON (keys sorted,
`signature` field excluded — `canonicalBundleBytes` in the app's
`shared/rsi.ts`), put the base64 signature in the bundle's `signature`
field, and pin the public key (SPKI PEM) in clients via
`SANREMES_RSI_PUBLIC_KEY`. Keep the private key out of this repo and out of
Vercel env unless you sign at publish time in CI.
