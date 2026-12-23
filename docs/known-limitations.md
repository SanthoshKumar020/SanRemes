# Known limitations

SanRemes is early but real: the loop works end to end, and some parts are still being hardened.
This page is the honest list, so nothing here surprises you after install. It describes the
product as it is — where a limit comes from a provider rather than SanRemes, it says so.

## Stable vs experimental, and which version to run

**Current stable release: SanRemes 1.4.0.** Run the latest stable release (Windows installer;
macOS and Ubuntu run the same version from source) unless you are deliberately testing a
pre-release build. Experimental features ship inside the stable release — the label means "not
live-tested end to end yet", not "separate download". There is one primary story: **start a
company, approve its team and tools, meet the team, work the first milestone**
([company-first-run.md](company-first-run.md)).

- **Stable** — the core loop: install, company packs and first run, Company Overview, team
  meeting, chat, approvals, Needs you, per-role tool grants, results. Early and being hardened
  (below), but this is the path new users should take.
- **Experimental** — shipped and usable, but not yet verified against real accounts end to end:
  the Telegram bridge (scan-to-link via a hosted relay), the growth engine, the bounded
  self-improvement (RSI) hosted service, and Linux packaging. Connector rows marked
  Experimental or Broken in [connector-matrix.md](connector-matrix.md) are experimental in the
  same sense. A dated pass in [p0-live-test.md](p0-live-test.md) is what removes the label for a
  surface — deploying a service alone does not.
- **Connector "Working" is not "live-tested".** Working/Limited in the matrix describe code
  paths read in the source; until a dated live test exists for that tool and path, treat every
  connector as "verify with your own account before you rely on it".

Operators running the optional hosted pieces follow [OPERATOR.md](OPERATOR.md); normal users
never deploy a service or handle a hosting token.

## First run

- **First-run setup is still being hardened.** The primary path — Home → Start a company → goal →
  pack → proposal → connect the required tools → meet the team → first milestone — works, but
  expect rough edges, and expect to be asked questions when the team gets stuck. The step-by-step
  guide, including how to skip a tool, cancel a sign-in, or unblock a bot, is in
  [company-first-run.md](company-first-run.md).
- **A model is required.** The free paths are GitHub Copilot's free plan (sign in with GitHub in
  the app, no card) and a free Groq API key. Free tiers have the provider's own limits; when a
  free tier runs out, bots pause until it resets or you switch model. Local agent CLIs
  (`claude`, `codex`, `grok`) also work if you already have them.
- **Hosted and mobile connectivity is still being built**, and webhook triggers currently use the
  local receiver rather than an always-on hosted relay, so SanRemes must be running to accept a
  delivery.

## Connected apps — states vary by tool

There is no single "all apps connected" state. Each tool connects its own way, and some are
limited, gated or experimental. The per-tool list for every company-pack tool — Working,
Limited, Experimental or Broken, by its real connection path, and explicitly not live-tested —
is in [connector-matrix.md](connector-matrix.md):

- **Free MCP / direct OAuth first.** Official provider MCP servers cover services such as GitHub,
  Notion and Google Workspace where the provider offers them, with direct OAuth sign-in and no
  middleman. Limits are each provider's own API limits. Details and the current list:
  [free-mcp-servers.md](free-mcp-servers.md).
- **Some free servers need extra setup.** Google Workspace servers need your own Google Cloud
  project with the matching APIs enabled and an OAuth client; Gmail drafts always work, but
  sending goes through Google's approval flow and availability varies by account. Slack's server
  needs a registered Slack app plus workspace admin approval — a bare URL paste will not connect.
- **Figma is gated and capped.** Only clients listed in Figma's MCP catalog can connect today, and
  SanRemes is not listed yet, so Figma does not connect from SanRemes for now. It is listed in the
  docs so the limit is visible, not as a working connection.
- **Free MCP servers carry no triggers.** They answer when a bot asks; they cannot wake a bot when
  something happens in an app ("when a new email arrives, do X"). App-event automations are a
  Composio-path feature.
- **Composio is optional, with your own key.** If you choose Composio, you bring your own project
  key; there is no built-in broker, and with neither a key nor a configured managed service,
  Connected apps shows a setup message instead of a catalog. A server using its own Composio key
  cannot watch apps for events yet. Some apps have no Composio-managed sign-in and connect only
  through an auth config holding your own OAuth app. See [composio.md](composio.md).
- **Connector Hub is advanced and self-hosted.** You install and run it on your own computer;
  SanRemes never embeds, installs, starts or updates it. See [connector-hub.md](connector-hub.md).
- **No pack requires an experimental or broken tool.** BigQuery, Google Analytics, Vercel
  and the other experimental tools rest on unverified Composio slugs with no free MCP path,
  so they are optional and labelled Experimental in the wizard; Figma does not connect
  through its free MCP server at all (above) and is out of the software pack entirely.
  Some required tools are still gated: the Google tools need your own Google Cloud project
  and the small-business pack's Stripe needs your own Composio key. Starting those teams
  with limited tools and connecting the required tool later, another way, is the expected
  route. Slack needs extra setup too — see [connector-matrix.md](connector-matrix.md) for
  each tool's real path.
- **Grants are per bot / per role.** Connecting an app does not hand it to everyone: you choose
  which bots may use it, and a company grants each tool only to the roles that use it. That is a
  safety property, but it means a bot can be blocked on a tool you connected for someone else —
  it then asks in **Needs you**, where you can connect it, choose another way, or skip.

## Platforms

- **Windows-first installer.** Windows x64 has the only published installer; it is unsigned, so
  Windows SmartScreen asks you to confirm it: check the file came from the official SanRemes
  GitHub releases page, then choose **More info → Run anyway** (step-by-step in the
  [README Quick start](../README.md#quick-start)). macOS and Ubuntu 24.04 x64 run from source
  with the source install script or the manual steps — no DMG, `.deb`, AppImage or other installer
  is published for them yet, and Linux packaging is experimental.
- **Host control varies by platform.** Bot control of your own computer is supported on macOS and
  Windows, beta with explicit opt-in on Ubuntu Xorg, and disabled on Ubuntu Wayland while its
  safety gate is unresolved. Chat, preview, cloud and Local VM computers remain available.
- **Voice varies by platform.** Reading replies aloud is free on built-in system voices. Hosted
  voice needs a Fish Audio or xAI key; dictation and calls listen on-device on macOS and through
  Fish Audio speech-to-text on Windows and Linux. See [voice-mode.md](voice-mode.md).

## Bots and templates

- **The directory holds 322 bot templates, not 322 live bots.** A template is a starting point —
  a role, instructions and suggested setup — that you add, configure and connect yourself. Nothing
  runs, and nothing has access to your accounts, until you add a template as a bot and grant it
  tools. Anywhere these docs say "322", read "322 templates".
- **Bots are agents, not guarantees.** They can be wrong, get stuck, or need a tool you have not
  connected. Approvals, the Needs you inbox and per-role grants exist so you stay in charge of
  what a bot can reach and what ships.

## Related

- [Start a company — first run](company-first-run.md)
- [P0 live test](p0-live-test.md) — the script that can remove an
  "experimental / not live-tested" label, with its failure log
- [Operator deploy checklist](OPERATOR.md) — relay / RSI / growth hosting
- [Soft-launch checklist](soft-launch-checklist.md) — recruiting the first 5–10 users and
  watching their first run, honestly
- [Connector live test](connector-live-test.md) — verifying a tool against a real account before
  its matrix status changes
- [Connector matrix](connector-matrix.md) — every company-pack tool, by its real path
- [Free MCP servers](free-mcp-servers.md) · [Composio](composio.md) ·
  [Connector Hub](connector-hub.md)
- [Changelog](../CHANGELOG.md)
