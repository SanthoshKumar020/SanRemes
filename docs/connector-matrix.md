# Connector matrix — company-pack tools, honestly

Every tool a company pack asks for, what its real connection path is in
the code today, and how much to trust it. There is no giant app
catalog and no single "all apps connected" state: each tool connects
its own way, and several are limited, experimental or broken. This page
is the per-tool version of [known-limitations.md](known-limitations.md).

**Not live-tested.** These statuses come from reading the code paths
(the pack definitions in `src/lib/company.ts`, the free-MCP list in
`server/free-mcp-servers.json`, the curated Composio slugs in
`shared/connector-curated.ts`, and the authorize flow in
`server/composio.ts`), not from connecting each app to a real account
in this pass. A status says what the code can do, not that anyone has
watched it succeed against a live account recently. Treat every row as
"verify with your own account before you rely on it".

## How a pack tool actually connects

Where a tool has a free MCP route, the company wizard's primary button
is **Connect {app} free**: it adds the provider's official MCP server
switched off, runs the provider's own sign-in, tests it, then switches
it on (`src/lib/free-mcp.ts`). The Apps route — a sign-in URL for the
tool's slug (`POST /api/connectors/:slug/authorize`), which is the
Composio path only, your own Composio project key or a managed broker
if one is configured (none is built in:
`DEFAULT_MANAGED_COMPOSIO_BROKER_URL` is empty) — is the advanced
secondary under "Connect another way", and the only button for tools
with no free route. The wizard and the company overview read both
inventories (Apps accounts and MCP servers) and merge them, so a tool
connected through free MCP — in the wizard or by adding the server
yourself under **Plugins → MCP servers → Add server**
([free-mcp-servers.md](free-mcp-servers.md)) — shows **Connected** in
the wizard, the overview and Apps alike. Limited rows are labelled
"Limited: extra setup needed, safe to skip for now", including the
limited required tools.

So every pack tool has up to three real paths, in the order SanRemes
recommends them:

1. **Free MCP / direct OAuth** — the provider's own MCP server, added
   by paste, no middleman, no Composio key. Only some providers offer
   one, and a few need extra setup (below).
2. **Composio (optional, your own key)** — the wizard button and the
   Connected apps catalog. Needs your own Composio project key (or a
   broker you configure). Apps SanRemes lists even when the live
   catalog cannot be read are the curated slugs in
   `shared/connector-curated.ts`; any other slug is passed to Composio
   unverified, and if Composio has no managed sign-in for it, it
   connects only through an auth config holding your own OAuth app
   ([composio.md](composio.md)).
3. **Connector Hub (advanced, self-hosted)** — a gateway you install
   and run yourself ([connector-hub.md](connector-hub.md)). Its
   provider count is an upstream registry count, not a verified list:
   no hub provider is verified against a live account until someone
   tests it, so the hub never raises a tool's status below.

Free MCP servers and the hub carry **no triggers**: they answer when a
bot asks, and cannot wake a bot when something happens in an app.
App-event automations are a Composio-path feature, and a server using
its own Composio key cannot watch apps for events yet.

## Status meanings

These statuses describe the connector code paths in the current stable
release (SanRemes 1.4.0 — run the latest stable release; see
[known-limitations.md](known-limitations.md#stable-vs-experimental-and-which-version-to-run)).
They are not the same axis as the product's stable/experimental labels:
the company-first core loop is the stable path, while a connector can be
Working, Limited, Experimental or Broken inside that release. In
particular, **Working does not mean live-tested, and no connector here is
labelled "stable" on its own** — a dated pass in
[p0-live-test.md](p0-live-test.md) (GitHub, Notion, one Google tool) or
[connector-live-test.md](connector-live-test.md) (every tool, per path)
is what earns stronger wording, for that tool and that path only.

- **Working** — a complete code path exists that needs no extra
  account setup beyond signing in (free MCP with plain OAuth, or a
  curated Composio slug). Still not live-tested in this pass.
- **Limited** — a real path exists, but it is gated: your own cloud
  project or OAuth app, an admin's approval, a provider approval flow,
  or the optional Composio key as the only route.
- **Experimental** — the slug is passed to Composio unverified: no
  free MCP server, no curated entry, nothing in the code confirming
  the toolkit exists under that slug or has a managed sign-in. It may
  connect, may need your own OAuth auth config, or may fail outright.
- **Broken** — the documented path does not connect from SanRemes
  today, for a reason outside this codebase.

## The matrix

Pack tools are listed once, with every pack that asks for them.
**Required** tools gate the wizard's connect step (you can still
continue with limited tools); the rest are optional and never block
starting the team.

| Tool | Pack(s) | Status | Real path(s) and the catch |
| --- | --- | --- | --- |
| GitHub (`github`) | Software, **required** | **Working** | Free MCP: GitHub's official hosted server, OAuth or personal access token, any plan. Also a curated Composio slug, so the wizard button works with your own Composio key. Limits are GitHub's own rate limits. |
| Vercel (`vercel`) | Software | **Experimental** | No free MCP entry and no curated Composio slug: the wizard passes the `vercel` slug to Composio unverified. With no Composio key/broker there is no Connect path at all; the fallback is "connect another way" (your own MCP server) or skip it — the DevOps seat then deploys some other way and says so. Not live-tested. |
| Sentry (`sentry`) | Software | **Limited** | Curated Composio slug only; no free MCP entry. Connects through the wizard/Connected apps only with your own Composio key (or a configured broker). |
| Figma (`figma`) | Marketing | **Broken** | Figma's official MCP server only accepts clients listed in Figma's MCP catalog, and SanRemes is not listed, so the free path does not connect from SanRemes today; it is also capped by plan/seat. A curated Composio `figma` slug exists, so the wizard path may work with your own Composio key, but that is unverified and not live-tested. It is not in the software pack at all, and in marketing it is optional and labelled as not connecting yet. Skip it on first run. |
| Slack (`slack`) | Software | **Limited** | Free MCP exists but is not a bare URL paste: it needs a registered Slack app (Marketplace-listed or internal) plus workspace admin approval before anyone can sign in. The curated Composio slug is the other route, with your own Composio key. Either way, expect setup, not one click. |
| BigQuery (`bigquery`) | Data | **Experimental** | No free MCP entry and no curated Composio slug: an unverified slug passed to Composio, and with no Composio key/broker the wizard cannot connect it. Optional and labelled Experimental in the wizard; connect it another way (your own MCP server) until this is verified. |
| Postgres (`postgres`) | Data | **Experimental** | Same unverified-slug situation as BigQuery. Nothing in the code confirms a managed sign-in exists for it; expect to bring your own auth config or your own MCP server. |
| dbt (`dbt`) | Data | **Experimental** | Same unverified-slug situation. No free MCP entry, no curated slug. |
| Metabase (`metabase`) | Data | **Experimental** | Same unverified-slug situation. No free MCP entry, no curated slug. |
| Google Sheets (`googlesheets`) | Data, **required**; Small business | **Limited** | Free MCP: Google's official Sheets server, but it needs your own Google Cloud project with the matching APIs enabled and an OAuth client marked for an AI-powered agent. Also a curated Composio slug. Free tier is 5,000 requests/day/project (Google's limit). |
| Google Analytics (`googleanalytics`) | Marketing | **Experimental** | No free MCP entry and no curated Composio slug: an unverified slug, and with no Composio key/broker the wizard cannot connect it. Optional and labelled Experimental in the wizard until verified. |
| Search Console (`searchconsole`) | Marketing | **Experimental** | Same unverified-slug situation. No free MCP entry, no curated slug. |
| LinkedIn (`linkedin`) | Marketing, Small business | **Experimental** | Same unverified-slug situation. No free MCP entry, no curated slug. |
| Notion (`notion`) | Marketing, **required**; Student | **Working** | Free MCP: Notion's official hosted server, OAuth 2.0 with PKCE, every plan. Also a curated Composio slug. |
| Canva (`canva`) | Marketing | **Experimental** | Same unverified-slug situation. No free MCP entry, no curated slug. |
| Google Docs (`googledocs`) | Student, **required** | **Limited** | Free MCP: Google's official Docs server, gated on your own Google Cloud project + OAuth client as with Sheets. Also a curated Composio slug, so the wizard path works with your own Composio key. |
| Google Drive (`googledrive`) | Student | **Limited** | Free MCP with the same Google Cloud setup; search/read/download/create/copy/upload work there, while move/rename/share/delete stay on the Drive API or in Drive itself. Also a curated Composio slug. |
| Gmail (`gmail`) | Student, Small business | **Limited** | Free MCP with the same Google Cloud setup; drafts always work, but send/reply/forward go through Google's server-side approval flow and availability varies by account. Also a curated Composio slug with named `gmail.*` tools. |
| Stripe (`stripe`) | Small business, **required** | **Limited** | Curated Composio slug only; no free MCP entry. The small-business pack's required tool therefore needs your own Composio key (or a configured broker) before the wizard can connect it; otherwise continue with limited tools. |

## What this means on first run

- No pack requires an experimental or broken tool. The required tools
  are GitHub (software), Google Sheets (data), Notion (marketing),
  Google Docs (student) and Stripe (small business); the Google tools
  are gated on your own Google Cloud project and Stripe on your own
  Composio key — starting those teams with limited tools and
  connecting the required tool later, another way, is the expected
  route, not a failure on your part.
- Optional tools never block the team. Experimental and broken rows
  are labelled as such in the wizard; skip Figma, and treat every
  Experimental row as "try it if you have a Composio key; otherwise
  skip and let the team ask when it needs it".
- Grants stay per role: connecting a tool hands it only to the seats
  that use it, and a blocked bot asks in **Needs you**, where you can
  connect it, choose another way, or skip.

## Related

- [P0 live test](p0-live-test.md) — minimum real-account script (GitHub,
  Notion, one Google tool, Telegram, company first run) and failure log
- [Connector live test](connector-live-test.md) — full per-tool procedure
- [Known limitations](known-limitations.md)
- [Start a company — first run](company-first-run.md)
- [Free MCP servers](free-mcp-servers.md) · [Composio](composio.md) ·
  [Connector Hub](connector-hub.md)
