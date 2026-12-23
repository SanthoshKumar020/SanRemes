# Operator deploy checklist — relay, RSI, growth

One page for the person who runs SanRemes' hosted pieces. The desktop app
needs none of this: a normal user installs SanRemes, starts a company, and
never creates a bot, deploys a service, or handles a hosting token. This
checklist is only for the owner/operator who chooses to run the optional
hosted services behind three **experimental** features:

| Service | Code | Feature it enables | Detail doc |
| --- | --- | --- | --- |
| Telegram relay | `relay/telegram-relay/` | Scan-to-link Telegram bridge (no token on the desktop) | [telegram-bridge.md](telegram-bridge.md), `relay/telegram-relay/README.md` |
| RSI service | `rsi-service/` | Bounded self-improvement: metrics ingest, config bundles, proposal review | [self-improvement.md](self-improvement.md), `rsi-service/README.md` |
| Growth service | `growth-service/` | Cron-drafted content/reel drafts with a human approval queue | [growth-engine.md](growth-engine.md), `growth-service/README.md` |

> **Honest status:** none of these three is live-tested end to end against
> production accounts as of SanRemes 1.4.0. Deploying one makes it
> *deployed*, not *verified* — run [p0-live-test.md](p0-live-test.md)
> afterwards and only then update the docs' wording, with the date and
> evidence. Until then every surface keeps saying "experimental, not
> live-tested".

## Secret handling — read before touching any dashboard

These rules apply to every token below, with no exceptions:

- **Never commit a secret.** Not in the repo, not in a `.env` file that
  could be committed, not in docs, issues, screenshots, or chat. Repo
  files hold variable *names* only (`.env.example` style). Real values
  live in exactly two places: the host's environment/secret store
  (Render/Fly/Railway/Vercel dashboard), or — for desktop-side keys — the
  app's local vault/settings, which are write-only in the UI.
- **A pasted token is a leaked token.** If a bot token, API key, or admin
  token has ever been pasted into a chat (including with an AI assistant),
  an issue, a log, or a screenshot, treat it as compromised even if nobody
  replied to it: **revoke/rotate it at the provider first**, then set the
  fresh value in the host dashboard. Do not deploy with a token that has
  been pasted anywhere, and do not "use it just for testing first".
  - Telegram bot token: @BotFather → `/revoke` kills the old token and
    issues a new one. Revoking breaks the bridge for everyone until the
    new token is set on the relay host and the relay restarts.
  - Provider API keys (Groq/Gemini/OpenRouter/Buffer/Composio/etc.):
    delete the exposed key in the provider console and create a new one.
  - Admin/cron tokens you invented (`RSI_ADMIN_TOKEN`,
    `GROWTH_ADMIN_TOKEN`, `CRON_SECRET`): generate a fresh long random
    value and replace it on the host; anything holding the old value
    stops working, which is the point.
- **The Telegram bot token never ships in the app.** In scan-only mode it
  exists only in the relay host's environment. It must not be baked into
  the desktop build, a release asset, or a default config value. The only
  desktop-side token path is the optional Advanced own-bot mode, where the
  user pastes *their own* token into Settings and it is stored locally,
  write-only, never shown again.
- **Least privilege, per environment.** Separate keys for Preview vs
  Production where the provider allows it; server-side variables only
  (never a client-exposed prefix such as `NEXT_PUBLIC_`); no key gets
  scopes the service does not use.
- **Vault, not files, on the desktop.** Keys a user enters in SanRemes
  Settings are stored locally and only ever surface as "configured"
  flags. Operators follow the same rule for their own machines: password
  manager / OS keychain for anything you must keep, host dashboard for
  anything a service needs, nothing in a text file in the repo folder.
- **If you suspect a leak:** revoke first, investigate second. Rotation
  steps per service are in the detail docs; the order is always
  revoke → set new value on host → restart/redeploy → re-verify
  (checklists below) → note it in the failure log
  ([p0-live-test.md](p0-live-test.md#failure-log-template)).

## 1. Telegram relay

Goal: users scan a QR in **Settings → Connected apps → Telegram** and link;
no user ever sees a token.

### Env (host dashboard only)

| Variable | Required | Notes |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | yes | Fresh BotFather token (see secret rules — revoke any previously pasted one and use the replacement). Environment only; never commit, never log. |
| `PORT` | no (8787) | Hosts usually inject this. |
| `RELAY_DATA_FILE` | recommended | JSON persistence for device bindings (0600) on a persistent disk/volume. Without it, bindings are in-memory and every restart means users re-pair. |
| `TELEGRAM_BOT_USERNAME` | no | Fallback if `getMe` is unreachable at boot. |

### Deploy

- [ ] Create the bot in @BotFather (`/newbot`) — or `/revoke` the old
      token if one was ever pasted anywhere, and use the new token.
- [ ] Deploy `relay/telegram-relay/` on Render, Fly.io, or Railway
      (commands per host in `relay/telegram-relay/README.md`). Node ≥ 22.
- [ ] **Exactly one replica/instance.** Persistence is a single JSON file
      written by one process, and the Telegram long-poll must run once.
      On Fly keep `min_machines_running = 1` and one machine.
- [ ] Attach persistent storage and set `RELAY_DATA_FILE` on it.
- [ ] Set `TELEGRAM_BOT_TOKEN` in the host's secret store — by hand, in
      the dashboard, never via a committed file.
- [ ] Point desktop builds/installs at the relay: the in-app default is
      the placeholder `https://telegram-relay.example.com`; set
      `SANREMES_TELEGRAM_RELAY_URL=https://<your-relay-host>` in the
      desktop environment (or pass `relayUrl` to
      `POST /api/telegram/enable`) until a real default ships.

### Verify

- [ ] `GET https://<relay-host>/health` returns `{ok, botUsername}` with
      the expected bot username.
- [ ] Run the Telegram section of [p0-live-test.md](p0-live-test.md) with
      your own account: scan → Start → Linked → `/status` → `/needs` →
      `/pause` → `/resume` → `/unlink`, and confirm an unlinked second
      account gets no forwarded commands.
- [ ] Restart the relay once and confirm the link survives (proves
      `RELAY_DATA_FILE` is really persistent) — or record that it does
      not and users must re-pair after restarts.
- [ ] Only after that passes: update [telegram-bridge.md](telegram-bridge.md)
      and the README from "not live-tested" to a dated live-test note.

## 2. RSI service (bounded self-improvement)

Goal: optional hosted half of the improvement loop — metrics ingest,
declarative config bundles, proposal review. It is **not** AGI and never
ships code to clients; approving a proposal does not publish anything.
Default client tier is 0 (local only, nothing leaves the machine), so
deploying this service changes nothing for users who do not opt in.

### Env (Vercel project settings)

| Variable | Required | Notes |
| --- | --- | --- |
| `RSI_ADMIN_TOKEN` | yes | Long random string; gates proposal review (`GET /api/proposals`, approve/reject, `/admin`). |
| `RSI_CONFIG_BUNDLE_JSON` | one of the two | The config bundle JSON to serve (see `rsi-service/config.example.json`); or commit a non-secret `config.json` next to `package.json`. Bundles are declarative data — never put secrets in one; the client validator rejects secret-shaped content. |
| `RSI_KV_URL` / `RSI_DATABASE_URL` | no | Durable storage. Without it, events/proposals are an in-memory ring buffer and vanish between serverless instances — a starter, not a database. |

Client-side (desktop env or `PUT /api/improvement/settings`):
`SANREMES_RSI_CONFIG_URL`, `SANREMES_RSI_INGEST_URL`, and
`SANREMES_RSI_PUBLIC_KEY` (pinned Ed25519 public key, SPKI PEM) if bundles
are signed. The **private** signing key stays out of the repo and out of
Vercel env unless signing happens in CI at publish time.

### Deploy

- [ ] Deploy `rsi-service/` to Vercel (`cd rsi-service && npx vercel`, or
      import the folder). Not deployed by default.
- [ ] Set the env vars above in the Vercel dashboard (Production; weaker
      separate values for Preview).
- [ ] Decide storage honestly: in-memory starter, or provision KV/Postgres
      and swap the state writes (validation layer unchanged). Record
      which one is live — do not describe in-memory as durable.
- [ ] If signing bundles: generate the Ed25519 keypair offline, sign the
      canonical bundle bytes, pin the public key in clients. Unsigned
      bundles over https are marked `unsignedDev` by the client — say so
      wherever the deployment is described.

### Verify

- [ ] `GET https://<deployment>/api/config` returns the intended bundle
      with an ETag; `bundleVersion`, `minAppVersion`, and `expiresAt` are
      the values you meant to publish.
- [ ] `GET /api/proposals` without `RSI_ADMIN_TOKEN` is rejected; with it,
      lists proposals + metric summary.
- [ ] Point one test install at it (tier 1, config + ingest URLs), poll
      config (`POST /api/improvement/config/poll`), and confirm the bundle
      applies only if every gate passes (schema, expiry, min version,
      canary, eval gate, signature when pinned) — then roll back
      (`POST /api/improvement/config/rollback`) and confirm the
      last-known-good bundle is restored.
- [ ] Confirm a tier-0 install sends nothing (default stays local-only).
- [ ] Record results in the failure log; keep "experimental" wording
      until a dated run passes.

## 3. Growth service

Goal: cron-drafted daily/weekly content drafts, claim-checked, queued for
human approval in Company Overview → Growth; approved drafts export
Buffer-ready. It **never posts, sends, or pays by itself** — approve means
export-ready, a human schedules/sends.

### Env (Vercel project settings)

| Variable | Required | Notes |
| --- | --- | --- |
| `GROWTH_ADMIN_TOKEN` | yes | Long random; gates drafts/metrics/leads/export admin routes and the approval page. |
| `CRON_SECRET` | yes | Long random; Vercel Cron sends it as bearer to `/api/cron/daily|weekly`. Routes must reject calls without it. |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` / `KV_REST_API_TOKEN`) | yes for real use | State store. Without it, state is in-memory and lost — drafts will not survive. |
| `OPENROUTER_API_KEY` / `GROQ_API_KEY` / `GEMINI_API_KEY` | no | Free LLM keys for draft generation; template drafts are used when no key is set. Server-side only. |
| `GROWTH_KILL_SWITCH` | no | `1` stops all generation/publishing immediately (see [growth-engine.md](growth-engine.md)). |
| `BUFFER_ACCESS_TOKEN`, `APP_BASE_URL`, `AI_DISCLOSURE_TEXT` | no | Only if Buffer export / canonical links / custom disclosure are actually used. |

### Deploy

- [ ] Import the repo in Vercel with **Root Directory = `growth-service`**.
- [ ] Add Upstash Redis (Vercel Marketplace) so state is durable.
- [ ] Set env vars above in the dashboard. Never commit keys; separate
      Preview/Production values where possible.
- [ ] Check the plan's cron limits before relying on the schedule
      (`/api/cron/daily` 09:00 IST, `/api/cron/weekly` Mon 09:00 IST;
      Hobby cron is daily-only and commercial use needs Pro or another
      host). Cron is a scheduled HTTP call, not an always-on daemon —
      nothing runs between invocations.
- [ ] In SanRemes, Company Overview → Growth panel: paste the service URL
      + `GROWTH_ADMIN_TOKEN` value (entered by the operator, stored
      locally, write-only like other keys).

### Verify

- [ ] `GET /api/export?health=1` responds; `/` approval page loads and
      rejects a wrong/absent admin token.
- [ ] Cron routes reject calls without the `CRON_SECRET` bearer.
- [ ] Trigger one daily run manually: it creates **drafts only**
      (`pending_review`), nothing is posted or sent anywhere, and
      re-triggering creates no duplicates (idempotent).
- [ ] Approve one draft and confirm it becomes export-ready (Buffer-ready
      JSON via `GET /api/export`) — and that approving still does not
      post it.
- [ ] Set `GROWTH_KILL_SWITCH=1`, trigger again, confirm generation
      stops; unset it and confirm normal drafting resumes.
- [ ] Record results in the failure log; keep "experimental" wording
      until a dated run passes.

## After any deploy: the honesty step

- [ ] Run the matching section of [p0-live-test.md](p0-live-test.md) and
      log pass/fail with date, app version, and service URL (host only —
      never tokens) in its failure-log table format.
- [ ] Update status wording only where evidence exists: "deployed on
      <date>, live test pending" is a different claim from "live-tested
      on <date>". Do not remove "experimental / not live-tested" from
      README, [known-limitations.md](known-limitations.md), or the detail
      docs on the strength of a deploy alone.
- [ ] Re-check free-tier/plan limits at deploy time; provider terms
      change and old numbers in these docs are not guarantees.

## Related

- [p0-live-test.md](p0-live-test.md) — the P0 live-test script and failure log
- [telegram-bridge.md](telegram-bridge.md) · [self-improvement.md](self-improvement.md) · [growth-engine.md](growth-engine.md)
- [known-limitations.md](known-limitations.md) — stable vs experimental, in user terms
- [connector-matrix.md](connector-matrix.md) — per-tool connector status
- [soft-launch-checklist.md](soft-launch-checklist.md) — first external users
