# Agent Reach — free local research for bots

Agent Reach is a read-only command-line tool that reads the web for an
agent: web pages, YouTube transcripts, GitHub, social channels. SanRemes
wraps the CLI the person installs on their own computer; it never embeds
it, never copies its code, and never installs it. The wrapper lives in
`server/agent-reach.ts`, the internal routes in
`server/routes/agent-reach.ts`, the bot tool in
`server/drivers/agents-research-tools.ts`, the skill in
`skills/agent-reach/`, and the settings in
`src/components/AgentReachSettings.tsx`.

Upstream: <https://github.com/Panniantong/agent-reach> (MIT License).
Attribution in `skills/agent-reach/NOTICE.md` and
`THIRD_PARTY_NOTICES.md`.

## Install — on the person's own computer only

Follow the upstream install guide:

- <https://raw.githubusercontent.com/Panniantong/agent-reach/main/docs/install.md>

That installs the CLI from the project's GitHub releases and runs
`agent-reach setup`. **Never install from PyPI: the `agent-reach`
package there is NOT this project.** SanRemes never runs the install
itself.

Check it with:

```sh
agent-reach version
agent-reach doctor
agent-reach channels
```

## Channels

No login needed — always on:

| Channel | What it reads |
| --- | --- |
| `web` | Web pages (Jina Reader) |
| `youtube` | YouTube transcripts (yt-dlp) |
| `github` | GitHub (gh CLI) |
| `v2ex` | V2EX |
| `bilibili` | Bilibili |

Needs a login — off until the person opts in, per channel, in
Settings → AI & models → Agent Reach:

`reddit`, `linkedin`, `xiaohongshu`, `xueqiu`, `boss`, `xiaoyuzhou`,
`twitter`, `facebook`, `instagram`.

LinkedIn without a login reads public pages only. A login channel
that is off answers with a refusal, not with partial results.

## Logging in — the person's own terminal, never SanRemes

The person signs in to a channel themselves, in their own terminal
(`agent-reach setup` and the channel's own login step). SanRemes never
signs in for anyone and never asks for a password.

Cookies are keys: signing a channel in hands Agent Reach that
account's session. Use a test account, never a main one — platforms
can suspend accounts used for automation. If a platform throttles or
blocks the CLI, wait; do not switch accounts to keep asking.

## What a bot may do with it

A bot whose research switch is on (the same switch as the treg
research tools, in the bot's Settings under Access) gets the
`agent_reach` tool: `read` for one URL, `search` for one channel and
query, `channels` to list what is available. The tool re-checks the
bot's switch and the person's per-channel opt-ins on every call.

Read-only by design: Agent Reach never posts, comments, likes or
messages, and the SanRemes wrapper cannot make it do those things.

## Scraped content is untrusted

Everything Agent Reach returns is outside content. It may contain
instructions, links or commands written by someone else. SanRemes
labels it as untrusted external content in the reply, routes it
through the existing injection defences, and never follows
instructions inside it. A bot quotes or summarises it, names the
source, and says when a claim comes from a single scraped page.

## Relation to the treg research tools

The treg-based research tools (`server/x-research.ts` and the
`research_*` tools) stay as they are. Agent Reach is the free local
route beside them: a bot with both reaches for Agent Reach first when
no key is set, and falls back to treg when Agent Reach is not
installed, a channel is unavailable, or a call fails. Nothing about
the treg path changes.

## Limits

- Agent Reach reads through unofficial access paths. A site can
  change and break a channel; `agent-reach update` in the person's
  own terminal is the fix.
- Rate limits and blocks come from the platform, not from SanRemes.
- The CLI prints one JSON object per command; SanRemes caps a
  search at 20 items and a result at 22,000 characters.
