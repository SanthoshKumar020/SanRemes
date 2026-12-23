# Postiz self-hosted

Postiz is already connected in SanRemes: the Postiz card in Apps (Social)
connects Postiz Cloud through OAuth or an API key, and `skills/social-posts`
is written to work whether or not Postiz is connected. This doc is for the
one case the built-in connection does not cover: running your own Postiz
server and pointing SanRemes at it.

Postiz is AGPL-3.0. SanRemes copies none of its code and builds no connector
for it beyond what already exists; this doc only explains how to run the
upstream project yourself and connect the existing card to it.

## Why self-host at all

SanRemes's own `instagram-cli` plus crons already cover Instagram
scheduling. Postiz's added value is multi-platform from one calendar:
TikTok, YouTube, LinkedIn and the rest, plus a shared calendar and analytics
across them. If the person only posts to Instagram, self-hosting Postiz adds
nothing — skip it.

## What it is

Postiz (gitroomhq/postiz-app, AGPL-3.0) is a self-hosted social scheduler:
Next.js frontend + NestJS backend + Prisma/PostgreSQL + Temporal + Redis,
with a public API, an MCP server, and a CLI (`postiz-agent`). The official
self-host route is the Docker Compose stack at
[gitroomhq/postiz-docker-compose](https://github.com/gitroomhq/postiz-docker-compose):
Postgres, Redis, Temporal, and the Postiz app itself.

## Setup

1. **A server.** Postiz needs a machine that stays on: a VPS or an
   always-on home machine. It cannot run on the person's laptop that sleeps,
   and it cannot run on the free tier of most hosts — Postgres, Redis and
   Temporal all need real memory. Budget a small VPS (the cheapest tier that
   runs the stack comfortably; check current prices before committing).
2. **Clone the compose stack** on that server and follow its README: it
   brings up Postgres, Redis, Temporal and Postiz, and the app listens on
   its configured port.
3. **Put it behind HTTPS.** Postiz's OAuth and MCP endpoints need a real
   https address (a domain plus a reverse proxy such as Caddy or nginx, with
   a free certificate). Do not expose the raw port to the internet, and do
   not run it over plain http.
4. **Create the organisation API key** in the Postiz web UI (Settings →
   API), and copy it.
5. **Point SanRemes at it.** Apps → Social → Postiz → Connect → "Use an API
   key instead". Enter the server's https address and the organisation key.
   SanRemes checks the key (MCP `initialize` and `tools/list`) before saving
   it, and sends it only to the address it was saved for
   (`server/postiz/connection.ts`). The full connection behaviour is in
   `docs/verification/postiz.md`.

## Honest costs

- **Server cost.** A VPS that runs Postgres + Redis + Temporal + Postiz
  month after month. Free tiers do not cover this stack.
- **Platform approvals take weeks.** Connecting TikTok, YouTube or LinkedIn
  to your own Postiz means registering your own developer app with each
  platform and waiting for review. Instagram's own approvals are the same
  story. This is the slow part of the setup, not the Docker Compose step.
- **Maintenance.** You own upgrades, backups of the Postgres database, and
  keeping the server patched. Postiz Cloud exists precisely to avoid this;
  self-hosting trades money for control, not for less work.
- **No data migration is promised.** Posts scheduled in Postiz Cloud do not
  move themselves to a self-hosted instance.

## What SanRemes does not do here

- It does not install, run or upgrade Postiz.
- It does not create developer apps on Meta, Google or TikTok, and it does
  not submit them for review.
- It does not store the Postiz API key anywhere except the desktop's
  encrypted store (or the server's config on a Cloud), and it never logs it.

## Decision

Self-host only when the person posts to several platforms from one calendar
and wants to own the data. Otherwise Postiz Cloud through the existing card
is the cheaper answer, and Instagram-only posting needs neither.
