# Free MCP servers — connect apps without a middleman

SanRemes bots can use MCP servers you add per bot (**Plugins → MCP
servers → Add server**). This page lists the official, free MCP servers
worth adding, so you can connect services such as GitHub and Notion
without paying a broker like Composio and without sharing one
account's quota across users. Not every entry is a bare sign-in: Slack
needs a registered Slack app plus workspace admin approval, Google
Workspace servers need your own Google Cloud project, and Figma does
not connect from SanRemes today — each entry's catch is in the table
below, and the per-tool status (Working / Limited / Experimental /
Broken, not live-tested) is in [connector-matrix.md](connector-matrix.md).
The machine-readable list lives in `server/free-mcp-servers.json`.

## The deal, plainly

- **Free.** Every server below is run by the provider itself (GitHub,
  Notion, Slack, Google, Figma) and costs nothing to connect.
- **No monthly caps from a middleman.** There is no broker counting your
  calls. The only limits are each provider's own API limits — for
  example Google's free tier of 5,000 requests a day per project for
  each Workspace product, or GitHub's own rate limits.
- **Your accounts, your keys.** Each user connects their own accounts
  with their own sign-in. Nothing is shared across SanRemes users.
- **No triggers.** These servers answer when a bot asks them something.
  They cannot wake a bot up when something happens ("when a new email
  arrives, do X"). That event-driven trigger feature remains a
  Composio-only feature — SanRemes does not offer it through these
  servers, and this page does not claim otherwise.

## How to add one

1. Open **Plugins → MCP servers → Add server**.
2. Paste the server's URL (remote servers) or the `mcpServers` JSON
   block (local servers). SanRemes works out the connection from the
   paste.
3. Sign in with the provider in the browser when it asks. Tokens go in
   headers, never in the address.
4. The server turns on once it answers with its tool list
   (*Connected: N tools*). One that does not answer stays off and says
   why.

Choose which bots get each server under **Bot access** on the server's
card. Bots set to use every enabled MCP server inherit it; bots with an
explicit selection must include the server by name.

## The list

| Server | Address | Sign-in | Notes |
| --- | --- | --- | --- |
| GitHub | `https://api.githubcopilot.com/mcp/` | OAuth or personal access token | Free for all GitHub users, any plan. |
| Notion | `https://mcp.notion.com/mcp` | OAuth 2.0 with PKCE | Works on every plan. Legacy SSE endpoint retires 23 Feb 2027 — use this URL. |
| Slack | `https://mcp.slack.com/mcp` | OAuth, via a registered Slack app | Needs a registered Slack app plus workspace admin approval; a bare URL paste will not work. |
| Gmail | `https://gmailmcp.googleapis.com/mcp/v1` | OAuth 2.0 | Google Workspace MCP, GA since 24 Nov 2026. Drafts always work; sending goes through Google's approval flow. |
| Google Drive | `https://drivemcp.googleapis.com/mcp/v1` | OAuth 2.0 | Google Workspace MCP, GA since 24 Nov 2026. |
| Google Docs | `https://docsmcp.googleapis.com/mcp/v1` | OAuth 2.0 | Google Workspace MCP, GA since 24 Nov 2026. |
| Google Sheets | `https://sheetsmcp.googleapis.com/mcp/v1` | OAuth 2.0 | Google Workspace MCP, GA since 24 Nov 2026. |
| Google Slides | `https://slidesmcp.googleapis.com/mcp/v1` | OAuth 2.0 | Google Workspace MCP, GA since 24 Nov 2026. |
| Google Calendar | `https://calendarmcp.googleapis.com/mcp/v1` | OAuth 2.0 | Google Workspace MCP, GA since 24 Nov 2026. |
| Google Chat | `https://chatmcp.googleapis.com/mcp/v1` | OAuth 2.0 | Google Workspace MCP, GA since 24 Nov 2026. |
| Google Tasks | `https://tasksmcp.googleapis.com/mcp/v1` | OAuth 2.0 | Google Workspace MCP, GA since 24 Nov 2026. |
| Google People | `https://people.googleapis.com/mcp/v1` | OAuth 2.0 | Google Workspace MCP, GA since 24 Nov 2026. Note the host has no `mcp` infix. |
| Figma | `https://mcp.figma.com/mcp` | OAuth 2.0 | **Gated and capped — see below.** |
| Blender (local) | stdio: `uvx mcp-for-blender` | None — localhost only | No account, no key, no caps. See `docs/blender-studio.md`. |

## Google Workspace — setup notes

Google hosts one MCP server per product. All of them went generally
available on 24 Nov 2026 (they were in preview before that). To use
one:

1. In your own Google Cloud project, enable the matching MCP API (for
   example `gmailmcp.googleapis.com`) and the matching product API.
2. Create an OAuth client of type Web application and mark it for use
   by an AI-powered agent.
3. Add the server URL in SanRemes and sign in with Google.

The free Standard tier allows 5,000 requests a day per project for
each product; a paid Scaled tier is billed from 1 Apr 2027. Two things
to know before relying on them: from 1 Feb 2027 Google requires AI
agents to reach Workspace through these servers (or the Workspace CLI)
instead of the REST APIs, and the Gmail server's send, reply and
forward tools go through Google's server-side approval flow, so
availability varies by account — drafts always work, sending may not.

## Slack — setup notes

Slack's server speaks Streamable HTTP only: no SSE endpoint and no
Dynamic Client Registration. It needs a registered Slack app with a
fixed app ID (Marketplace-listed or internal) and workspace admin
approval before any user can sign in. Pasting the bare URL without
that app in place will not connect.

## Figma — gated and capped

Figma's server exists, but only clients listed in Figma's MCP catalog
(VS Code, Cursor, Claude Code) can connect to it today, and SanRemes
is not listed — join Figma's waitlist. It is also not unlimited:
Figma caps tool calls by plan and seat (Starter/View/Collab about 20
a month; Pro/Org Full/Dev 200 a day; Enterprise 600 a day). It is
listed here so the limit is visible, not as a working connection.

## Blender — local, free, no caps

The Blender MCP server runs on your own laptop alongside Blender
itself. It is the only entry here that is not a remote URL: add it as
a stdio server with command `uvx` and argument `mcp-for-blender`.
The Blender Studio skill pack drives it — full laptop setup, the
wire protocol and the 26 skills are in `docs/blender-studio.md`.
