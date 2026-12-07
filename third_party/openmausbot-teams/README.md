# OpenMausBot Teams (milind-soni/openmausbot-teams) — attribution

Source: https://github.com/milind-soni/openmausbot-teams — MIT License,
Copyright (c) 2026 Milind Soni and OpenMausBot contributors (verified
2026-11-29). The full license text lives upstream; no team file, skill
file, or manifest from the repo is copied into this repo.

OpenMausBot Teams is a set of six portable team playbooks, each a single
Markdown file with YAML frontmatter (`botmrr: 1`): a Chief of Staff, two
to four specialist bots, a shared room, playbooks with triggers and
instructions, and routines that start paused. OpenMausBot installs the
Markdown directly. SanRemes is a fork of OpenMausBot, so the playbooks
map directly onto SanRemes Systems: each playbook became one prebuilt
System in `server/systems/prebuilt.ts`, restated in SanRemes's own
words, with its bots, room rules, playbooks, and paused routine carried
in the instructions.

## What was adapted

| Playbook | System | Bots | Chief | Routine (paused) |
|---|---|---|---|---|
| SEO Growth — Find SEO Growth Opportunities | `system-seo-growth` | Nova, Scout, Atlas, Quill | Nova | Weekly search review, Mon 09:00 |
| Engineering — Ship Software Safely | `system-engineering-team` | Ada, Lin, Pixel, Rigel | Ada | — (none) |
| 100x Marketing — Launch a Measurable Campaign | `system-100x-marketing` | Maya, Echo, Orbit, Lens | Maya | Weekly experiment review, Fri 15:00 |
| Reddit Lead Miner — Find Qualified Reddit Leads | `system-reddit-lead-miner` | Scout, Relay | Scout | Weekday lead scan, Mon–Fri 09:00 |
| Competitor Watch — Watch Competitor Moves | `system-competitor-watch` | Watcher, Prism | Prism | Monday competitor brief, Mon 08:30 |
| Inbox Follow-up — Recover Unanswered Sales Emails | `system-inbox-follow-up` | Keeper, Nudge | Keeper | Weekday follow-up review, Mon–Fri 08:30 |

Every System carries the source's Activation block (Chief reads the whole
System, confirms the goal first, roles run one at a time with outputs kept
separate, nothing is sent, published, spent, deleted, or scheduled without
explicit approval) and its Completion rule (one clear result, evidence
distinguished from inference, sources cited, what still needs a human
stated).

## Connector gaps — adapted, not invented

SanRemes does not have every connector the playbooks name, so each
System says so in its own instructions instead of pretending otherwise:

- **Reddit (required by Reddit Lead Miner)** — SanRemes has no Reddit
  connector. The System asks the person to connect one or paste the
  conversations in, and says so plainly when neither is available.
- **Gmail (required by Inbox Follow-up)** — SanRemes has a Gmail
  connector, so Keeper/Nudge run as written.
- **Google Sheets (optional ×4), GitHub (optional ×1), Slack
  (optional ×1), HubSpot (optional ×1)** — each System works from what
  the person provides when the connector is absent.
- **Computer capability (Competitor Watch only)** — SanRemes has no
  always-on page watcher. Watcher works from fetched page text and
  search results and says which evidence is live and which is supplied.
- **Routines** — the playbooks' routines start paused in the source and
  stay paused here: each System names its routine and says it runs only
  when the person explicitly enables it. Systems do not create or enable
  schedules on their own.

## What was deliberately NOT included

- **The generated install manifests** (`teams/<slug>/team.mausteam.json`)
  and the v2 `skills/<name>/SKILL.md` files — the v1 package files
  already contain the same playbook instructions inline, and SanRemes
  Systems carry them.
- **The BotMRR evidence-ledger material** in the same repo — out of
  scope for this build.
- **Any live team installation** — the Systems are instruction bundles.
  Creating the bots, rooms, and routines is the person's action in the
  app, as the source's own install flow requires.
