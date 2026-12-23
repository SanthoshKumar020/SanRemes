# SanRemes Telegram relay

One hosted bot, many desktops. The user scans a QR in SanRemes Settings → Telegram, Telegram opens
`t.me/<bot>?start=<pair code>`, and this relay binds that chat to their desktop. Allowlisted commands
(`/status`, `/companies`, `/needs`, `/ask`, `/pause`, `/resume`, `/unlink`, `/help`) forward over a persistent
WSS channel to the desktop, which replies through the relay. **No bot token ever reaches the desktop app** —
it lives only in this service's environment.

## How it works

- Desktop → `POST /v1/devices/register {deviceId, secret, pairCode}`: the secret is stored as a SHA-256 hash;
  the pair code (hashed, 3-minute, one-time) is what the QR carries.
- Chat → `/start <pairCode>`: binds `chat_id ↔ device`. A chat re-pairing to another desktop moves.
- Desktop holds `WSS /v1/device`, authenticating with `{type:"auth", deviceId, secret}` as the first frame
  (never in the URL). Commands arrive as `{type:"command", id, chatId, username, text}`; the desktop answers
  `{type:"reply", id, text}`. `{type:"linked"|"unlinked"|"ready"}` frames keep its state honest.
- Desktop → `POST /v1/devices/:id/send` (Bearer device secret) for notifications;
  `POST /v1/devices/:id/unlink`, `POST /v1/devices/:id/pair/cancel`, `GET /v1/devices/:id/status`.
- `GET /health` → `{ok, botUsername}`.
- Rate limits: per chat (20/min), per device (60/min), registrations per IP (30/min).
- Unlinked chats and non-allowlisted commands are answered by the relay and never forwarded.
  `/unlink` works even while the desktop is offline.

## Environment

| Variable | Required | Meaning |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | yes | BotFather token. Environment only — never commit it, never log it. |
| `PORT` | no (8787) | HTTP/WSS port. Hosts usually inject this. |
| `RELAY_DATA_FILE` | no | JSON persistence file for device bindings (0600). Without it, bindings are in-memory and a restart means users re-pair. |
| `TELEGRAM_BOT_USERNAME` | no | Fallback if `getMe` is unreachable at boot; normally read from `getMe`. |

Persistence is a single JSON file written by one process: **run exactly one replica**. For multiple replicas,
swap `RelayStore`'s file for shared storage first.

## Deploy

Node ≥ 22 (the service runs TypeScript directly with `--experimental-strip-types`; only dependency is `ws`).

**Render**: New → Web Service → root directory `relay/telegram-relay`, build command `npm install`,
start command `npm start`, add env vars above, attach a persistent disk and set
`RELAY_DATA_FILE=/data/relay-data.json`. Health check path `/health`.

**Fly.io**: `fly launch` in this directory (internal port = `PORT`, default 8787), `fly secrets set
TELEGRAM_BOT_TOKEN=...`, add a volume mounted at `/data`, set `RELAY_DATA_FILE=/data/relay-data.json`,
and keep `min_machines_running = 1` with a single machine (the long-poll must run once).

**Railway**: New service from this directory, start command `npm start`, add env vars, add a volume and set
`RELAY_DATA_FILE` to a path on it. Keep replicas at 1.

After deploying, point the desktop at it: set `SANREMES_TELEGRAM_RELAY_URL=https://<your-relay-host>` in the
desktop's environment (or pass `relayUrl` to `POST /api/telegram/enable`). The in-app default is the
placeholder `https://telegram-relay.example.com` until the hosted relay has a real URL.

## Develop

```sh
npm install
npm test          # core rules: pairing, auth hashing, routing, rate limits (no token needed)
TELEGRAM_BOT_TOKEN=... npm start
```
