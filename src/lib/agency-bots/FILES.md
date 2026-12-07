# Files created

All paths are relative to the repository root.

## Bot templates

- `src/lib/agency-bots/engineering.ts` — 13 engineering templates
- `src/lib/agency-bots/engineering-2.ts` — 27 engineering templates
- `src/lib/agency-bots/engineering-3.ts` — 26 engineering templates
- `src/lib/agency-bots/design.ts` — 4 design templates
- `src/lib/agency-bots/design-2.ts` — 6 design templates
- `src/lib/agency-bots/marketing.ts` — 7 marketing templates
- `src/lib/agency-bots/marketing-2.ts` — 15 marketing templates
- `src/lib/agency-bots/marketing-3.ts` — 15 marketing templates
- `src/lib/agency-bots/personal.ts` — 4 specialized templates
- `src/lib/agency-bots/specialized-2.ts` — 18 specialized templates
- `src/lib/agency-bots/specialized-3.ts` — 18 specialized templates
- `src/lib/agency-bots/specialized-4.ts` — 19 specialized templates
- `src/lib/agency-bots/product-testing-security.ts` — 6 product, testing, and security templates
- `src/lib/agency-bots/product-2.ts` — 4 product templates
- `src/lib/agency-bots/testing-2.ts` — 7 testing templates
- `src/lib/agency-bots/security-2.ts` — 10 security templates
- `src/lib/agency-bots/gamedev.ts` — 21 game-development templates
- `src/lib/agency-bots/gis.ts` — 13 GIS templates
- `src/lib/agency-bots/spatial.ts` — 6 spatial-computing templates
- `src/lib/agency-bots/research.ts` — 1 research template
- `src/lib/agency-bots/sales.ts` — 9 sales templates
- `src/lib/agency-bots/project-management.ts` — 7 project-management templates
- `src/lib/agency-bots/paid-media.ts` — 7 paid-media templates
- `src/lib/agency-bots/support.ts` — 6 support templates
- `src/lib/agency-bots/academic.ts` — 6 academic templates
- `src/lib/agency-bots/finance.ts` — 5 finance templates
- `src/lib/agency-bots/healthcare.ts` — 3 healthcare templates
- `src/lib/agency-bots/index.ts` — `AGENCY_READY_BOTS` (all 283) and `AGENCY_BOT_MANIFEST`, plus `agencyBotManifest(id)`
- `src/lib/agency-bots/agency-bots.test.ts` — shape, uniqueness of ids and names, manifest, per-division counts, and Data Engineer stack tests

## Docs

- `src/lib/agency-bots/WIRING.md` — the two-line integration into `src/lib/ready-bots.ts`
- `src/lib/agency-bots/FILES.md` — this file

## Attribution

- `third_party/agency-agents/LICENSE` — upstream MIT license text from
  https://github.com/msitarzewski/agency-agents (Copyright (c) 2025
  AgentLand Contributors)

## Adaptation notes

- Every soul was rewritten into SanRemes's bot voice (plain words,
  instructions plus personality plus deliverables plus rules). No upstream
  file was copied verbatim, and no "you are a subagent" framing survives.
- The Recruitment Specialist upstream file is written for China's hiring
  platforms (Boss Zhipin, Lagou, Liepin, Zhaopin, 51job, Maimai); the
  template here is the generic full-cycle version, with no China-platform
  specifics.
- The Data Engineer template is pinned to the SanRemes stack: PySpark,
  Databricks, Delta Lake, medallion architecture, AWS Glue, S3, Airflow.
- Marketing categories split as specified: content and SEO to writing,
  social and growth to sales, short-video coach to design.
- The full upstream catalog is imported: 283 of the 284 agent files in
  the repo (330 .md files total). Skipped, because they are not agents:
  the 18 integration READMEs, the 16 strategy docs, playbooks, and
  runbooks, the 6 example workflows, the scripts i18n README, and the
  root README, CONTRIBUTING files, and SECURITY.md. One agent file was
  skipped as a duplicate: `integrations/mcp-memory/backend-architect-with-memory.md`
  duplicates the already-imported Backend Architect; its memory section is
  a pattern to add to any agent, not a distinct role.
- China-platform roles (Baidu, Bilibili, Douyin, Kuaishou, WeChat, Weibo,
  Xiaohongshu, Zhihu, Feishu, China e-commerce and localization) keep the
  platform name where the role is inherently platform-specific, with the
  playbook generalized beyond China-only tactics.
- Name collisions across divisions were disambiguated with distinct short
  names (the GIS cartography designer is Globe, not Chart; the Godot
  multiplayer engineer is Netcode, not Sync).

## Not done here

- `src/lib/ready-bots.ts` already spreads `AGENCY_READY_BOTS` first in
  `READY_BOTS`, so new templates appear in the New-Bot gallery with no
  further wiring; see `WIRING.md`.
- `NOTICE` and `LICENSING.md` were not edited (existing files). The
  committer should add the agency-agents attribution line there, following
  the existing entries, pointing at `third_party/agency-agents/LICENSE`.
