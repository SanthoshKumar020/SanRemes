# Webhook receiver

Outside services trigger SanRemes routines through a small HTTP receiver that
listens on loopback only. A received webhook starts an agent run on the
automation's assigned bot; nothing else on this computer, and nothing on the
network, can reach it.

## Listening address

The receiver binds `127.0.0.1` and, by default, the port right after the main
server: `8799` for the server, `8800` for webhooks. Override the port with
`SANREMES_WEBHOOK_PORT`. The listener itself never binds a public address.

Two environment variables change how the receiver is reached without changing
what it listens on:

- `SANREMES_WEBHOOK_SOCKET` — also listen on a Unix socket, for a proxy in
  another container (the compose files' Caddy). Not used on Windows.
- `SANREMES_WEBHOOK_PUBLIC_URL` — the base URL handed to senders instead of
  the loopback address, for example `https://bots.example.com`. This only
  changes the advertised address; the receiver still listens on loopback, and
  something else must proxy that public URL to it.

If the receiver cannot bind, the server logs `sanremes webhook receiver
unavailable` and keeps running without it; the Automations page reports it
as unavailable.

## Surfaces

Only two paths exist on the receiver. Everything else answers 404.

- `GET /health` — no auth. Answers `{ "app": "sanremes-webhooks", "ready": true }`.
- `POST /hooks/wh_<id>` — one endpoint per automation. Auth is a Bearer
  token in the `Authorization` header, or the secret as the last path
  segment (`/hooks/wh_<id>/<secret>`), the capability URL the app hands to
  the sending service. Any other method on a hook path answers 405.

An unknown endpoint id answers 401 with the same message as a wrong secret,
so a caller cannot probe which automations exist. A wrong secret is recorded
against the automation it named (one rolling record per 15-minute burst).

The same listener also hosts the bot API door (`/hooks/api/...`), the
outward hooks API the WhatsApp and Telegram bridges use. That is a separate
feature with its own keys; see `docs/bot-api.md`.

## Secrets

Each automation has its own secret, minted at creation: `whsec_` followed by
32 random bytes. Only its SHA-256 hash is compared on receipt, with a
constant-time comparison.

The secret is shown once — in the Automations page when the automation is
created or its address is replaced — and the browser keeps that one-time
value in local storage so the panel can show and copy it later. The server
keeps a sealed copy instead of the secret itself: `webhooks.json` holds the
hash plus an AES-256-GCM sealed copy, sealed under a 0600 `webhook-key` file
beside it that no backup carries, so the file alone never reveals a secret.
Automations created before secrets were kept have no sealed copy and their
address cannot be shown again; replacing the address mints a new one.

This is deliberately not the bot Vault (`server/secret-vault.ts`): the Vault
holds secrets a bot redeems once for its own turn. Receiver secrets are
service credentials the server itself must compare on every call, so they
live in the sealed webhook store.

Rotate a secret from the automation's panel ("Replace address") or
`POST /api/webhooks/<id>/rotate`. The old secret stops working at once and
the new one is returned in the response, shown once.

## What a delivery does

A delivery that passes auth, the event-type allowlist, the payload filter and
the rate limit is enqueued as a run on the automation's bot
(`routines.enqueueWebhook`), with the event rendered into the run's prompt.
The receiver answers 202 with `{ accepted: true, runId, deliveryId }` as
soon as the run is queued; the run itself happens on the bot's schedule.

Limits, per endpoint: bodies over 256 KiB are rejected with 413; at most 10
accepted deliveries a minute (429 past that); at most 3 unfinished runs at
once by default, raised in the automation's settings. A retry that repeats a
delivery id (`Idempotency-Key`, `X-Webhook-Id`, `X-GitHub-Delivery` or
`Webhook-Id` header) gets the original receipt back with `duplicate: true`
and starts no second run.

Deliveries can also land as plain posts instead of runs: a `post` automation
appends the payload to its "Updates" thread, and a room automation posts into
its group. Both are configured on the automation, not on the receiver.

A newly created automation that is switched off waits for a verification
event first: the first delivery is captured (its payload preview is kept on
the automation) and starts no run. Enabling the automation after that starts
normal deliveries.

The last 2,000 attempts and 2,000 delivery receipts are kept in
`webhooks.json`. The Automations page shows them per automation: recent
calls with their outcome and reason, the last received payload preview, and
the recent runs each delivery started.

## Payloads

JSON bodies are parsed as JSON, `application/x-www-form-urlencoded` bodies
as fields, anything else as raw text. The event type comes from
`X-GitHub-Event`, `X-Webhook-Event`, `X-Event-Type` or `CE-Type` when the
sender sets one.

## Managing automations

The Automations page lists every webhook automation alongside schedules and
app events, with its status, last run and a switch to pause it. Each
automation's panel shows its address, its secret (masked until shown),
recent calls, the last received payload and its recent runs, and offers
Replace address, Run now (a test delivery) and Delete.

The same operations exist on the main server's management API, which is
separate from the receiver and needs admin: `GET /api/webhooks` (list plus
attempts and receiver status), `POST /api/webhooks` (create, returns the
credential), `PATCH /api/webhooks/<id>`, `DELETE /api/webhooks/<id>`,
`POST /api/webhooks/<id>/rotate`, `POST /api/webhooks/<id>/test`,
`GET /api/webhooks/<id>/address`.

## Verifying

Focused tests, run from the repo root:

```sh
pnpm vitest run server/webhook-ingress.test.ts server/webhooks.test.ts server/webhook-requests.test.ts server/webhook-address.test.ts src/lib/webhook-credentials.test.ts
```

The ingress tests bind a real receiver on an ephemeral loopback port against
a temporary `webhooks.json`, including the loopback-only default bind, the
health endpoint, Bearer and capability-URL auth, duplicate suppression and
the 401 for unknown endpoints. For a live check, launch an isolated
fixture per `docs/verification/README.md` and call its receiver's `/health`
and a hook URL from the fixture's printed ports; never verify against the
user's live app or data.
