# Connector live test — verifying a tool against a real account

[connector-matrix.md](connector-matrix.md) states each company-pack
tool's connection path and status (Working / Limited / Experimental /
Broken) from reading the code. It is explicit that those statuses are
**not live-tested**: nobody, in that pass, connected each app to a real
account and watched it succeed. This page is the procedure for closing
that gap one tool at a time, so a status can be changed on evidence
rather than optimism.

**This pass cannot live-test the owner's accounts.** Writing or
following this checklist does not connect anything, and no result is
claimed here. A live test is done by a person, with their own account
(or a test account they control), on their own machine, signing in on
the provider's own page. Never ask anyone to share a password, API key,
token or session cookie for a test, never paste one into an issue, and
never test against an account, workspace, repo, property or Stripe
account you do not have permission to touch. Prefer throwaway targets:
a test repo, a test Notion workspace, a test Slack workspace, a
sandbox dataset, Stripe **test mode** only.

Until a tool has a dated, evidenced run of this procedure, its matrix
status stays exactly as written — including "not live-tested".

## The two paths, per the matrix

Every tool below has up to two paths worth testing. Test them
separately and record them separately; a pass on one says nothing
about the other.

1. **Free MCP / direct OAuth** — the provider's official MCP server,
   added by the tester under **Plugins → MCP servers → Add server**
   ([free-mcp-servers.md](free-mcp-servers.md)), then granted to
   specific bots under **Bot access**. No middleman, no Composio key.
   Connecting this way gives bots the tool; it does **not** flip the
   company wizard row to Connected, because the wizard reads the
   Composio inventory. That mismatch is expected behaviour to record,
   not a connector failure.
2. **Composio with the tester's own project key** — the wizard's
   **Connect {app}** button and the **Connected apps** catalog
   ([composio.md](composio.md)). There is no built-in broker
   (`DEFAULT_MANAGED_COMPOSIO_BROKER_URL` is empty), so with no key and
   no configured broker there is no Connect path and Connected apps
   shows a setup message — that is the documented state, not a bug.
   Curated slugs (`shared/connector-curated.ts`) are listed even when
   the live catalog cannot be read; any other slug is passed to
   Composio unverified and may need an auth config holding the
   tester's own OAuth app.

The self-hosted Connector Hub ([connector-hub.md](connector-hub.md))
is a third, advanced path. A hub result never raises a tool's matrix
status on its own, so it is out of scope for this procedure except as
a note in the evidence log.

## Tools in scope

| Tool | Pack / role | Matrix status today | Free MCP path | Composio own-key path |
| --- | --- | --- | --- | --- |
| GitHub (`github`) | Software, **required** | Working | Official hosted server, OAuth or PAT, any plan | Curated slug |
| Vercel (`vercel`) | Software, optional | Experimental | None | Unverified slug, passed through |
| Sentry (`sentry`) | Software, optional | Limited | None | Curated slug only |
| Slack (`slack`) | Software, optional | Limited | Exists, but needs a registered Slack app + workspace admin approval | Curated slug |
| Notion (`notion`) | Marketing, **required** | Working | Official hosted server, OAuth 2.0 + PKCE, every plan | Curated slug |
| Figma (`figma`) | Marketing, optional | Broken | Official server, but SanRemes is not in Figma's MCP catalog, so it does not connect today | Curated slug, unverified |
| Google Analytics (`googleanalytics`) | Marketing, optional | Experimental | None | Unverified slug, passed through |
| BigQuery (`bigquery`) | Data, optional | Experimental | None | Unverified slug, passed through |
| Stripe (`stripe`) | Small business, **required** | Limited | None | Curated slug only |

No pack requires an experimental or broken tool. Stripe is required by
the small-business pack but gated on the tester's own Composio key, so
"continue with limited tools" is the expected route without one.

## Before any test

- [ ] Record the SanRemes version, install source (official release /
      source), OS, and the model the bot will use. A connector result
      without a version cannot update the matrix.
- [ ] Use a test target you control: throwaway repo, test workspace,
      test project, sandbox dataset, Stripe test mode. Note the target
      *type* in the log ("personal test repo"), never private names,
      account emails or IDs in anything shared.
- [ ] Decide the safe read and the safe write for the tool (per-tool
      steps below) before connecting. Reads first. Writes only to the
      test target, only after approving the bot's proposed action, and
      cleaned up afterwards where the provider allows.
- [ ] Check what access the consent screen asks for and write it down.
      If it asks for more than the test needs (for example write access
      to every repo), that is a finding even if the test passes.
- [ ] Have the evidence log open (below) and a way to capture the
      exact error text, redacted.

## Generic run — every tool, every path

Run these in order. Stop at the first failure, record it, and do not
improvise around it with a different account or a pasted token.

1. **Connect.** Follow the per-tool steps. Sign in only on the
   provider's own page; never type a provider password into SanRemes
   chat. Note where the flow lands you and whether SanRemes notices
   (**Check again** in the wizard; *Connected: N tools* for a free MCP
   server).
2. **Tool list.** Confirm the server/account actually advertises tools,
   and note the count. "Connected" with zero tools is a fail.
3. **Grant narrowly.** Grant the tool only to the role/bot that should
   have it. Confirm a bot without the grant cannot use it, or is
   blocked into **Needs you** with connect / another way / skip.
4. **Safe read.** Ask the bot for the per-tool read below. The answer
   must match what you can see in the provider's own UI for the test
   target. A plausible-sounding answer that does not match is a fail —
   check, do not eyeball.
5. **Safe write (where listed).** Approve exactly one small write to
   the test target, verify it in the provider UI, then clean it up
   (close the test issue, delete the test page/message where possible).
   No write test on production data, ever; tools with no safe write
   are read-only tests and the log says so.
6. **Restart.** Quit and reopen SanRemes. The connection, the grant and
   a repeated safe read should survive without signing in again.
7. **Cancel case.** Disconnect or revoke, then start connecting again
   and cancel on the provider page (or close the sign-in tab, or deny
   consent). Return and **Check again**: nothing connected, nothing
   granted, no half-state, and the wizard still lets you continue with
   limited tools. Then reconnect properly if the test continues.
8. **Network-drop case.** Two variants, both on the test target:
   - Drop the network (Wi-Fi off / cable out) *during* the sign-in
     redirect, restore it, and return. Expected: a clear not-connected
     state or a clean retry, never a phantom Connected.
   - Drop the network *during* a tool call, restore it, and retry the
     same request. Expected: a visible error for the dropped call, and
     **no duplicate write** after retry (one test issue/page/message,
     not two). Check the provider UI, not just the chat.
9. **Wrong-account / revoke case.** If you connected the wrong
   account, **Revoke** the grant from the company overview and
   disconnect the account in **Connected apps** (or remove the MCP
   server / its Bot access). Confirm the bot can no longer use the
   tool. Leave the test target disconnected at the end unless you
   deliberately keep it, and say which in the log.

## Pass / fail criteria

A path **passes** for a tool only if all of these hold in one run:

- Connect completes through the documented path with no workaround
  (no pasted session cookie, no undocumented URL, no second account).
- A non-zero tool list is advertised, and the grant reaches only the
  intended role/bot.
- The safe read returns data that matches the provider UI for the
  test target.
- The safe write, where one is listed, lands exactly once in the test
  target after approval — and the network-drop retry creates no
  duplicate.
- The connection survives an app restart.
- Cancel leaves nothing connected or granted; revoke/disconnect
  actually removes the bot's access.
- Errors, where they occurred, were visible and accurate (a dropped
  network says so; it does not report success).

A path **fails** if any step needs an undocumented workaround, shows
Connected with no tools, returns data that does not match the
provider, writes somewhere other than the approved test target,
duplicates a write on retry, loses the connection on restart, or
leaves access in place after revoke. A fail is a result: log it,
file it with the connector bug template, and leave the matrix status
unchanged (or lower it, per the update procedure).

Two expected non-passes are not regressions: Figma's free MCP server
refusing SanRemes (not in Figma's catalog), and a bare Slack MCP URL
paste failing without a registered Slack app and admin approval. Both
confirm the matrix; record them as "confirmed as documented", not as
new bugs — unless the error message misleads the user about why.

## Per-tool steps

### GitHub — Software, required, Working

- **Free MCP:** **Plugins → MCP servers → Add server**, paste
  `https://api.githubcopilot.com/mcp/`, sign in with OAuth (or a
  personal access token scoped to the test repo if OAuth is not
  available — record which, and never record the token). Grant under
  **Bot access** to the Developer/QA/DevOps seats, not the Designer.
- **Composio:** save your own Composio project key first
  ([composio.md](composio.md)), then wizard **Connect GitHub** or
  **Connected apps → GitHub** with a unique account label; sign in;
  **Check again** should show **Connected**.
- **Safe read:** list open issues, or read the README, of the test
  repo; match against github.com.
- **Safe write:** create one clearly-labelled test issue in the test
  repo after approval, verify it, close it.
- **Watch for:** consent asking for organisation-wide access you did
  not intend; the wizard row staying un-Connected on the free MCP
  path (expected — log whether it confused anyone); GitHub rate-limit
  errors reported as connection failures.

### Vercel — Software, optional, Experimental

- **Free MCP:** none. There is no documented free path; the fallback
  is your own MCP server ("connect another way") or skipping it, and
  the DevOps seat deploys some other way and says so.
- **Composio:** the `vercel` slug is unverified — no curated entry, so
  the wizard passes it through and Composio may have no managed
  sign-in for it, in which case it connects only through an auth
  config holding your own OAuth app. With no Composio key/broker there
  is no Connect path at all. Record exactly which of those happens;
  "the slug does not exist / no managed sign-in" is the key evidence
  either way.
- **Safe read (only if it connects):** list projects or the latest
  deployment status of a test project; match the Vercel dashboard.
- **Safe write:** none against a real project. A preview deployment of
  a throwaway project is the ceiling, and only if you can delete it
  afterwards. Never a production deploy as a test.
- **Watch for:** a connect that succeeds but advertises no deployment
  tools, or tools scoped to the wrong team/account.

### Sentry — Software, optional, Limited

- **Free MCP:** none.
- **Composio:** curated slug only, so the wizard / Connected apps path
  with your own Composio key is the whole test. Without a key, the
  expected result is the setup message, recorded as such.
- **Safe read:** list recent issues in a test Sentry project; match
  the Sentry UI. Use a project with a known test error so "no issues"
  can be distinguished from "not really connected".
- **Safe write:** none by default. Do not resolve, assign or delete
  real issues to prove write access; if you test a write at all, it is
  on a synthetic issue in the test project, recorded and undone.
- **Watch for:** organisation/project scoping — reading the wrong
  project's issues is a fail even if the call succeeds.

### Slack — Software, optional, Limited

- **Free MCP:** `https://mcp.slack.com/mcp` exists but is not a bare
  URL paste: it needs a registered Slack app (Marketplace-listed or
  internal) plus workspace admin approval before anyone can sign in.
  Test the bare paste once to confirm it fails as documented, then —
  only if you have a test workspace where you are admin — the
  registered-app route. Never test in an employer's workspace without
  permission.
- **Composio:** curated slug; wizard / Connected apps with your own
  key, unique label per workspace/account.
- **Safe read:** list channels, or read recent messages in a test
  channel you created; match the Slack client.
- **Safe write:** post one clearly-labelled test message in the test
  channel after approval, verify it, delete it.
- **Watch for:** admin-approval blocks presented as generic errors;
  grants reaching bots that should not read the workspace; duplicate
  message after the network-drop retry.

### Notion — Marketing, required, Working

- **Free MCP:** **Plugins → MCP servers → Add server**, paste
  `https://mcp.notion.com/mcp` (not the legacy SSE endpoint), sign in
  with OAuth 2.0 + PKCE, confirm *Connected: N tools*, grant under
  **Bot access** to the marketing roles that use it.
- **Composio:** curated slug; wizard **Connect Notion** or Connected
  apps with your own key; **Check again** shows **Connected**.
- **Safe read:** search for, or read, a known page in a test workspace;
  match Notion itself.
- **Safe write:** create one draft page in the test workspace after
  approval, verify it, delete/trash it.
- **Watch for:** the consent screen's page/workspace picker — granting
  the whole workspace when you meant one section is a finding; the
  wizard row not flipping on the free MCP path (expected); duplicate
  page after the network-drop retry.

### Figma — Marketing, optional, Broken

- **Free MCP:** `https://mcp.figma.com/mcp` only accepts clients listed
  in Figma's MCP catalog and SanRemes is not listed, so the expected
  result today is refusal. Run it once to confirm the refusal and
  capture the exact error; a clear "not a listed client" style message
  confirms the matrix, a misleading generic error is a UX bug worth
  filing. It is also plan/seat capped, so even a future pass must
  record the plan tested.
- **Composio:** a curated `figma` slug exists, so the wizard path with
  your own key *may* work; that is unverified. Test it as an
  unverified claim, not as a promised connection.
- **Safe read (only if a path connects):** read metadata/comments of a
  test file you own; match Figma.
- **Safe write:** none. Do not edit a design file to prove access.
- **Watch for:** any UI copy implying Figma is connected or required.
  It is optional, labelled as not connecting yet, and skipping it on
  first run is the expected route. A Composio pass does not make the
  free path any less broken; record the paths separately.

### Google Analytics — Marketing, optional, Experimental

- **Free MCP:** none. (Google's Workspace MCP servers do not cover
  Analytics; do not substitute a Sheets/Docs result for this row.)
- **Composio:** the `googleanalytics` slug is unverified, with no
  curated entry. As with Vercel, record whether Composio has a managed
  sign-in for the slug at all, or whether it needs your own OAuth auth
  config. No key/broker means no Connect path — expected, logged.
- **Safe read (only if it connects):** an aggregate report (for
  example sessions by day, last 7 days) for a test property, or a
  property you own and may query; match the Analytics UI for the same
  property and range. Aggregate numbers only — no user-level or
  personally identifying data in the log or any issue.
- **Safe write:** none. Analytics configuration is never a test write.
- **Watch for:** the wrong property being queried (a successful call
  against someone else's property is a fail), and quota/permission
  errors reported as "not connected".

### BigQuery — Data, optional, Experimental

- **Free MCP:** none in the list. Your own MCP server is the
  "connect another way" fallback and does not change this row.
- **Composio:** the `bigquery` slug is unverified, no curated entry.
  Record whether a managed sign-in exists or an own-OAuth auth config
  is required. No key/broker means the wizard cannot connect it —
  expected, logged.
- **Safe read (only if it connects):** list datasets, or run a
  `SELECT` with an explicit `LIMIT` against a sandbox dataset you
  control. Check the bytes/cost estimate first where the tool shows
  one; never run an unbounded query against production tables, and
  never test with a project whose billing you do not own.
- **Safe write:** none. No table creation, loads or deletes as a
  connection test.
- **Watch for:** project/billing scoping in the consent and the tool
  list; a query silently running against a different project than the
  one named.

### Stripe — Small business, required, Limited

- **Free MCP:** none.
- **Composio:** curated slug only, so the required tool of the
  small-business pack needs your own Composio key (or a configured
  broker) before the wizard can connect it; otherwise continuing with
  limited tools is the expected route. Test only with a Stripe account
  you control, in **test mode**.
- **Safe read:** read the test-mode balance, or list test-mode
  products; match the Stripe dashboard with test mode on. Confirm —
  from the dashboard, not from memory — that you are looking at test
  data before and after the test.
- **Safe write:** at most, create one test-mode product/price after
  approval, verify it in the dashboard, and archive/delete it. Never
  a live charge, refund, payout, subscription or customer change as a
  test; never connect a live-mode account to "see if it works".
- **Watch for:** any ambiguity about test vs live mode in what
  SanRemes shows — that ambiguity alone is a fail worth filing, even
  if the call succeeds; restricted-key vs full-key scoping, recorded
  without ever recording the key.

## Evidence log

One entry per tool, per path, per run. Keep account identifiers,
private target names and secrets out of anything shared; link the
filed issue instead.

| Field | What to write |
| --- | --- |
| Date / tester | Date, and profile only (maintainer, soft-launch tester #) — no account email |
| Build | SanRemes version, install source, OS |
| Tool / pack | For example `github`, Software required |
| Path | Free MCP / Composio own key / wizard Connect; OAuth or PAT where relevant |
| Target type | Test repo / test workspace / sandbox dataset / Stripe test mode |
| Consent asked | Scopes/permissions the provider screen requested, in plain words |
| Steps result | Connect, tool count, grant, safe read, safe write, restart, cancel, network-drop, revoke — pass/fail each |
| Evidence | What matched the provider UI; exact redacted error text for any failure |
| Verdict | Pass / fail / confirmed-as-documented, against the criteria above |
| Issue | Link to the connector bug issue, if filed |

## Updating the matrix from a result

1. **File first.** A fail, and any surprising pass on an experimental
   slug, gets a connector bug issue
   (`.github/ISSUE_TEMPLATE/connector_bug.yml`) with the evidence log
   entry, redacted, before any doc changes.
2. **One run, one row, one path.** Update only the tested tool's row in
   [connector-matrix.md](connector-matrix.md), and say which path was
   tested. A free-MCP pass does not verify the Composio path, or the
   reverse.
3. **Date and version the claim.** Replace "not live-tested" for that
   path with the test date and SanRemes version (for example
   "live-tested 2026-12-23 on v1.1.3, free MCP path, test repo"). A
   status with no date decays back to unverified as providers change.
4. **Status changes follow the definitions, not enthusiasm:**
   - GitHub / Notion passing confirms **Working** for the tested path.
   - Sentry / Slack / Stripe passing stays **Limited** — the gate
     (own Composio key, registered Slack app + admin approval) is
     still real; the row gains a live-tested date, not a promotion.
   - Vercel / Google Analytics / BigQuery passing through Composio
     moves **Experimental → Limited** at most: the slug is now
     verified, but the only path is still the tester's own Composio
     key (or own OAuth auth config), with no free MCP server.
   - Figma stays **Broken** while the free MCP catalog gate stands,
     even if the Composio path passes; the row then records both facts
     separately. It leaves Broken only when a documented path connects
     from SanRemes for a normal user, evidenced by a run of this
     procedure.
   - A previously passing tool that now fails is downgraded in the
     same change that records the failure. Do not leave a stale
     Working row standing on an old date.
5. **Keep the caveats that are still true.** Rate limits, plan/seat
   caps, admin approvals, own-project gates and "no triggers on free
   MCP" stay in the row unless the test specifically disproved them.
6. **Sync the short version.** If a status change alters what a first
   user should expect, update [known-limitations.md](known-limitations.md)
   in the same change, and check the wizard labelling still matches
   (experimental/broken tools optional and labelled; no pack requiring
   one).

## Related

- [Connector matrix](connector-matrix.md) — the statuses this
  procedure verifies
- [Soft-launch checklist](soft-launch-checklist.md) — where connector
  findings surface with real users
- [Free MCP servers](free-mcp-servers.md) · [Composio](composio.md) ·
  [Connector Hub](connector-hub.md)
- [Known limitations](known-limitations.md)
