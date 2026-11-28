# Files created

All paths are relative to the repository root.

## Bot templates

- `src/lib/agency-bots/engineering.ts` — 13 engineering templates
- `src/lib/agency-bots/design.ts` — 4 design templates
- `src/lib/agency-bots/marketing.ts` — 7 marketing templates
- `src/lib/agency-bots/personal.ts` — 4 personal templates
- `src/lib/agency-bots/product-testing-security.ts` — 6 product, testing, and security templates
- `src/lib/agency-bots/index.ts` — `AGENCY_READY_BOTS` (all 34) and `AGENCY_BOT_MANIFEST`, plus `agencyBotManifest(id)`
- `src/lib/agency-bots/agency-bots.test.ts` — shape, uniqueness, manifest, and Data Engineer stack tests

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
- Nothing else from the upstream repo was imported (GIS, healthcare, game
  dev, spatial computing, academic, finance, legal, medical, and
  China-platform agents are all out of scope).

## Not done here

- `src/lib/ready-bots.ts` was not edited; see `WIRING.md` for the edit.
- `NOTICE` and `LICENSING.md` were not edited (existing files). The
  committer should add the agency-agents attribution line there, following
  the existing entries, pointing at `third_party/agency-agents/LICENSE`.
