# SanRemes through OmniRoute (free models with failover)

Chat for a SanRemes bot goes: bot → OmniRoute on this machine
(`http://localhost:20128/v1`) → whichever free provider still has quota.
OmniRoute holds the provider keys and the failover chain; SanRemes sees
one OpenAI-compatible engine and sends it a Combo name such as
`auto/best-free`. The reel's prescription maps directly: the best Combo on
the main bot, the fastest Combo on background bots and Job Bot, separate
provider instances per sub-bot where wanted.

Everything here is free-only. No step asks for a paid key, a paid service
or a card. The laptop steps are yours to run; nothing in this doc runs
them for you.

## Security first

Do these before anything else. OmniRoute is a local gateway that holds
every provider key, so a misconfigured one is worse than no gateway.

- **Pin the version.** Install exactly `omniroute@3.8.54` (17 Nov 2026).
  Never `npm i -g omniroute` (latest): the version is the only thing you
  control, and the patch status of the RCE below is contested.
- **Set the management password immediately.** The default is literally
  `CHANGEME`. Change it on first login, before adding any key.
- **Loopback only, login required.** Keep `requireLogin` on and bind to
  `localhost` only. **Never expose port 20128** — not to a LAN, not to
  the internet, not through a tunnel. Anyone who reaches it can spend
  your provider keys.
- **CVE-2026-88062.** Critical (9.5), unauthenticated remote code
  execution in OmniRoute, with a contested patch status. The mitigations
  are configuration, not version trust: pinned version, password set,
  login required, loopback only, port never exposed. Re-check the CVE
  before trusting a newer version.
- **Ownership.** The repo moved to a commercial org on 21 Oct 2026 and
  now lives at https://github.com/cheaper-inference/OmniRoute (MIT).
  That is a fact to weigh, not a blocker: the gateway runs locally and
  your keys never leave the machine except to the providers you add.
- **Keys at rest.** OmniRoute stores keys in a local SQLite database
  encrypted with AES-256-GCM. Telemetry is off by default; leave it off.

## Install OmniRoute

On the Windows laptop:

1. Install Node 22.22.2+ or 24+ if it is not there already
   (`node --version` to check). OmniRoute needs it; older Node is not
   supported.
2. `npm i -g omniroute@3.8.54`
3. Start it with `omniroute serve`. On a tight machine run it headless
   instead: `omniroute serve --headless`.
4. Open the dashboard at http://localhost:20128 and set the management
   password immediately (see above), then copy the API key the
   dashboard shows. SanRemes needs that key in the next section but
   one; the management password is separate and stays in OmniRoute.

No Docker is needed. OmniRoute runs on Windows as-is. It idles at
~541 MB RAM, which is tight on a 7.2 GB laptop alongside SanRemes —
headless mode helps; do not also run a local model server at the same
time unless you have RAM to spare.

## Connect the free providers

Add each provider's key inside OmniRoute (its dashboard, not SanRemes).
Limits below were verified 2 Dec 2026; providers change them without
notice, and OmniRoute's own dashboard shows live usage when a cap is
near.

| Provider | Key | Verified free limits |
| --- | --- | --- |
| Groq | Groq API key, no card | gpt-oss-120b / gpt-oss-20b / qwen3-27b; 30 RPM, 1,000 RPD, 8K TPM, 200K TPD per model. Unverified report of a cut to 10 RPM / 100 RPD from 14 Dec 2026 — treat the lower numbers as possible. |
| OpenRouter `:free` | OpenRouter key, no card | 20 RPM, 50 RPD. A one-time purchase of $10 or more raises this to 1,000 RPD — that is paid, optional, and never a setup step. |
| NVIDIA NIM | Free NVIDIA Developer account | Up to 40 RPM, prototyping only, 100+ models. |
| Google AI Studio | Google AI Studio key, no card | Limits are per-project and vary. Note the free tier may be used for training. |
| GitHub Models | GitHub personal access token | Prototyping use, low limits. |

Do not use:

| Provider | Why not |
| --- | --- |
| Cerebras | Now needs a verified payment method; the $5 trial is not a free tier. |
| Mistral | Free API access was removed in early Nov 2026. |
| OpenCode Zen | Its free tier refuses non-OpenCode clients (HTTP 403). |

## Create a failover Combo

In the OmniRoute dashboard, create a Combo: an ordered chain of models
that OmniRoute drains in order. Use the `priority` (also called
`fill-first`) strategy — drain the first model, then the next — with
your best model first and your fastest second, or use an `auto/*`
alias such as `auto/best-free`, which OmniRoute scores live. OmniRoute
has 22 Combo strategies; `priority` / `fill-first` and `auto/*` are
the ones this setup needs.

Failover is per request: when a model hits quota, fails or is locked
out, the request moves to the next model in the chain. Give the Combo
a name you will recognise in SanRemes, for example `best-free` — the
name is yours, and it is the model ID you type in SanRemes below.

## Point SanRemes at it

No code change is needed: the openai-compat driver already accepts an
arbitrary local gateway.

1. Open **Settings → AI & models → Providers**.
2. Add **Other (OpenAI-compatible)** with:
   - **Name:** `OmniRoute`
   - **Base URL:** `http://localhost:20128/v1`
   - **API key:** the OmniRoute API key from its dashboard.
3. **Do not enter a model list.** A saved list pins the catalog and
   would hide Combo names. Leave the models field empty so Combo
   names can be typed free-form.
4. Pick the model for a bot by typing the Combo name, for example
   `auto/best-free` or your named Combo `best-free`. SanRemes sends
   the name verbatim to the gateway; it is OmniRoute, not SanRemes,
   that resolves it to a provider model.

`localhost` here means the machine running the SanRemes server,
including when you open the app remotely. Plain HTTP is allowed only
to this machine; a public gateway would need HTTPS.

## Assign models per bot

A bot's model is its own ModelSelection (instance + model), so
different bots can use different instances and models:

- **Main bot:** the best Combo (`auto/best-free`, or your named
  best-first Combo). This is the bot that talks to you.
- **Background bots and Job Bot:** the fastest Combo, so background
  work does not burn the best model's quota or wait behind it.
- **Separate provider instances per sub-bot, where wanted:** a bot
  can also point at a provider directly — for example a Groq instance
  added the same way, with the Groq key and `gpt-oss-120b` as its
  model — instead of going through the Combo. That is a per-bot
  choice, not a global one.

Change a bot's model in its own settings; nothing else needs to move.

## FreeLLMAPI (optional, chained — not the default)

FreeLLMAPI was evaluated and skipped as the default: it is a
self-hosted router (`http://localhost:3001/v1`, MIT, 61,352 stars),
not a hosted API — you bring your own provider keys — and its terms
say "personal experimentation and learning, not production… swap in a
paid API before you ship". No SLA, solo author, no status page, and
behind OmniRoute it is redundant (the same free providers, broader
catalog in OmniRoute).

As an opt-in personal experiment only, it plugs into OmniRoute as a
Custom OpenAI-compatible provider: base URL
`http://localhost:3001/v1`, key `freellmapi-…`, model `auto`. Never
as the default chain, and never for anything you ship.

## What it does not do

- **Gateway-down failover is unverified.** SanRemes has no failover
  inside its drivers: in-driver retry is same-model-only (3
  attempts). Turn-level automatic recovery exists, is off by default,
  makes one backup attempt, and fires only when a turn "provably
  never started" (usage limit, sign-out). Whether a down gateway
  qualifies was not verified — assume a dead OmniRoute stops the bot
  until OmniRoute is back, and keep the recovery setting off unless
  you have tested it.
- **Free tiers still bind.** A Combo drains to the next model when a
  cap hits, so late in the day the bot answers on a weaker or slower
  model. That is the trade, not a bug; check OmniRoute's usage view
  before concluding the bot got worse.
- **Image generation is a separate bar.** Chat compatibility alone
  does not make a gateway work for images; see
  [Image generation](image-generation.md) ("Custom gateway
  compatibility") for what an image gateway must accept.
- **RAM.** ~541 MB idle for OmniRoute alone. On the 7.2 GB laptop,
  run it headless and do not stack other local servers beside it.

## Laptop checklist (yours to run)

1. Node 22.22.2+ or 24+ installed.
2. `npm i -g omniroute@3.8.54` — pinned, never latest.
3. `omniroute serve` (or `serve --headless`).
4. Dashboard at http://localhost:20128: management password changed
   from `CHANGEME`, login on, loopback only.
5. Free provider keys added in OmniRoute (Groq first).
6. Combo created: best → fastest, `priority` / `fill-first`, or
   `auto/best-free`.
7. SanRemes: **Settings → AI & models → Providers** → add
   **Other (OpenAI-compatible)**, name `OmniRoute`, URL
   `http://localhost:20128/v1`, OmniRoute API key, no model list.
8. Main bot on the best Combo, background / Job Bot on the fastest.
9. Send one message on each bot and confirm the reply came through
   the gateway (OmniRoute's dashboard shows the request).
