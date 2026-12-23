# Connector Hub — a self-hosted connector gateway (experimental)

The Connector Hub is a self-hosted connector gateway
(`Anil-matcha/open-agent-connector`, Apache-2.0) that lets bots reach
providers such as GitHub, Gmail, Slack, Notion, Google Calendar, Zoho,
HubSpot, Linear, Stripe and Twilio through one MCP server
instead of one server per app. Upstream's registry lists 268
providers; that is a registry count, not a verified list — no hub
provider is verified against a live account until someone tests it
(see "What it does not do" below), so do not read the count as
"268 working apps". SanRemes registers it as a single
remote MCP server named `connector-hub` and talks to the one the
person installed on their own computer. It never embeds the connector,
never installs it, never starts it and never updates it.

The wrapper lives in `server/connector-hub.ts`, the settings routes in
`server/routes/connector-hub.ts`, the settings section in
`src/components/ConnectorHubSettings.tsx`.

Upstream: <https://github.com/Anil-matcha/open-agent-connector>
(Apache-2.0). Attribution in `THIRD_PARTY_NOTICES.md`.

## Install — on the person's own computer only

Upstream publishes **no releases and no tags** (verified 2026-12-02:
the repo's Releases and Tags counts are both 0), so there is no
release tag to pin. Install from the commit SanRemes verified:

```sh
git clone https://github.com/Anil-matcha/open-agent-connector
cd open-agent-connector
git checkout 3cde26911964ebbd4b7cb6206535b8629aa2a7ce
```

That commit is the one the 2026-12-02 smoke test verified live
(268 providers / 8,546 actions, `/health` answering, MCP endpoints
failing closed without a token). Never install from `main`: it moves,
and nothing pins it.

Then, from the checkout's `server/` directory, with Python 3.11+:

```sh
python -m venv .venv
.venv/bin/pip install -r requirements.txt
CONNECTOR_EXPOSE_LOCAL_TOKEN=false .venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000
```

Set `CONNECTOR_EXPOSE_LOCAL_TOKEN=false` every time. It defaults to
`true`, which lets any loopback caller fetch the admin token from
`/api/auth/status`. SanRemes never uses that endpoint and never needs
the admin token.

Check it with:

```sh
curl http://127.0.0.1:8000/health
```

which answers
`{"status":"healthy","service":"ConnectorHub","version":"1.0.0"}`.
On Windows the same commands run in PowerShell with `.venv\Scripts`
in place of `.venv/bin`. If port 8000 is already in use, pick another
free port and point SanRemes at it instead.

## First connection

1. In the connector console (`http://localhost:3000` when the console
   is running, or the API), connect the provider account the bot may
   use — for example GitHub, read-only to start.
2. In the same console, mint a **scoped runtime token** whose grants
   cover only the actions that bot needs. Tokens are deny-by-default:
   a token with no `github_*` grants cannot call GitHub at all.
3. In SanRemes, open **Settings → AI & models → Connector Hub**:
   check the endpoint (default `http://127.0.0.1:8000/mcp`), paste
   the runtime token, press **Test connection** (it probes the
   connector and counts the tools the token reaches), then turn the
   hub on.
4. Ask a bot to do one small read-only thing through it, for example
   "list my GitHub repositories".

The token is saved in the SanRemes Vault. The hub entry keeps only a
`vault:<id>` pointer in its authorization header, so the token value
never sits in `config.json`, and listings show the header name only.
The same one-click entry is also available by hand: add a remote MCP
server in **Plugins → MCP servers → Add server** with URL
`http://127.0.0.1:8000/mcp` and an `authorization` header of
`Bearer vault:<id>`, the way the curated servers in
`docs/free-mcp-servers.md` are added. The curated catalog itself is a
docs list plus a paste, not a coded offer: `server/free-mcp-servers.json`
is read by its validation test only, and the hub follows the same
shape — a docs entry plus the Settings switch above.

## What a bot is shown

Five meta-tools only, enforced by the MCP gate on every engine:

`list_apps`, `list_connections`, `search_actions`, `get_action_guide`,
`execute_action`.

A bot discovers an action (`search_actions` → `get_action_guide`)
and runs it (`execute_action`). The connector also exposes every
provider action as a direct MCP tool — 8,546 of them in one
unpaginated 14.9 MB list — and a bot is never handed that raw list:
the gate refuses any direct provider tool (for example
`github_get_current_user`) with "Tool selection excludes this tool".

Hub actions are tool calls like any other: in Ask-first mode the
approval card still fires before `execute_action` runs. A token that
allows an action does not approve it.

## What SanRemes never holds

- **Provider credentials.** GitHub PATs, Google OAuth tokens, Slack
  tokens and the rest live only in the connector's own encrypted
  store. SanRemes never sees them, never copies them into its Vault,
  and never sends them anywhere.
- **The connector's admin token.** Connections and runtime tokens are
  created in the connector's own console, by the person, in their own
  browser. SanRemes cannot mint tokens, add connections, or read the
  connector's admin routes.
- **Anything but one runtime token.** The Vault holds one scoped
  runtime token, nothing else. Nothing migrates provider credentials
  into the Vault.

## Per-bot tokens are not built yet

Phase 1 is one shared token for every bot. Per-bot tokens, a grant
picker and a revoke flow are Phase 2. Until then, every bot shares
the one token — but the connector still refuses any action the token
doesn't allow, so a token granted only `github_*` actions cannot
touch Slack or Gmail no matter which bot holds it.

## Key backup — the person's job

The connector encrypts saved provider credentials with a key that
lives under the connector's `server/data/` directory (the
`CONNECTOR_ENCRYPTION_KEY` environment value). Losing that key makes
saved credentials unrecoverable, even from a good database backup.
The upstream backup script (`deploy/backup/connector-backup.sh`)
snapshots the database daily and keeps 14 days, and saves the env
file with the key — keep that env backup **separate from the database
backup**, so one lost copy cannot take both.

## Status

Settings shows the hub alongside Agent Reach, and the config-status
frame carries it too: installed / not installed (from the `/health`
probe, cached like the Agent Reach probe), on / off, and whether a
token is saved. A missing or down connector reads as "not installed",
never as a broken feature, and the probe asks again an hour after it
was off — no retry storm.

## Troubleshooting

- **"Connector Hub isn't running."** Start it in its own terminal
  (see Install). SanRemes never starts it. Check the endpoint in
  Settings matches the port it actually listens on.
- **"The Connector Hub refused the saved token."** The token was
  revoked or expired. Mint a new runtime token in the connector
  console and save it again. The old token stays dead; nothing
  retries it.
- **"The saved token doesn't allow that action."** The action is
  outside the token's grants. Widen the token in the connector
  console — SanRemes cannot widen it.
- **A bot says a hub tool is excluded.** The bot's own tool selection
  in Access names hub tools explicitly; the meta-tools default only
  applies when it doesn't. Add the meta-tools to that bot's selection,
  or clear the selection.
- **To disconnect:** press **Disconnect** in Settings. SanRemes drops
  the stored token from the Vault and removes the hub entry. Revoking
  the token in the connector console has the same effect on the
  connector's side; do both when the token may have leaked.

## What it does not do

- **No triggers.** The connector has no webhook, subscription or
  scheduled-polling feature. "When a new email arrives" stays open;
  only Composio provides it.
- **No hosted service.** Self-hosted, single `default` tenant, one
  computer. It does not give SanRemes a cloud connector service.
- **No verified providers.** 268 providers is a registry count, not a
  guarantee: upstream's own warning is that not every provider action
  or OAuth flow has been verified against a live account. A hub
  provider is marked unverified until tested against a real account,
  and is promoted to the curated tier in `docs/free-mcp-servers.md`
  only after that live check.
- **No embedding.** It is a Python server the person runs. If it is
  not running, hub tools are simply unavailable, the same way Agent
  Reach tools are when the CLI is absent.
