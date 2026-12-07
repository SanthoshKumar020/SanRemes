---
name: skill-scout
description: "Search existing local, marketplace, GitHub, and web skill sources before creating a new skill. Use when the person wants to create, build, fork, or find a skill for a workflow."
---

# Skill Scout

Use this skill before creating a new skill. The goal is to avoid
duplicating existing work, while still vetting anything external before
adoption.

Source: adapted from ECC's skill-scout skill
(https://github.com/affaan-m/ECC), MIT license. The search-before-create
workflow is kept; the sources are SanRemes's skill library and registry
first. The wording is SanRemes's own.

## When to use

- The person says "create a skill", "build a skill", "make a skill", or
  "new skill".
- The person asks "is there a skill for X?" or "does a skill exist that
  does Y?"
- The person describes a workflow and you are about to suggest creating a
  new skill.
- The person wants to fork or extend an existing skill.

If the person explicitly says to skip search or create from scratch,
acknowledge that and proceed with the requested creation workflow.

## How it works

### Step 1 — Capture intent

Extract:

- The task the skill should perform.
- The trigger conditions for using it.
- The domain, tools, frameworks, or data sources involved.
- Three to five search keywords plus useful synonyms.

### Step 2 — Search local sources

Search SanRemes's own library first:

- `skills/` — the bundled skill directories. Read the manifests: id,
  name, description, trigger terms.
- The Registry (Team page → Registry) — Systems and skills with versions
  and dependencies. A skill that already exists there, or a System that
  already covers the workflow, ends the search.

If a local skill covers the workflow, say so and stop. Creating a second
skill for the same job splits the library and confuses every bot that
has to choose between them.

### Step 3 — Search outside sources

If nothing local fits, search GitHub, marketplaces, and the web for a
skill that does. For each candidate, check:

- License: clear and compatible (MIT or similar). An unclear license ends
  the candidacy.
- Maintenance: recent activity, and evidence someone runs it.
- Fit: what it does, and what it assumes (a hook runtime, a CLI, a paid
  service). An assumption SanRemes cannot meet is a failed fit, not a
  detail.
- What it pulls in: dependencies, install steps, and any service it
  calls.

### Step 4 — Decide: adopt, adapt, or build

- **Adopt** — it does the job as-is. Read it fully first, then install
  it through the library's own flow.
- **Adapt** — it does most of the job. Adapt it in SanRemes's voice,
  rewrite what assumes another runtime, keep the attribution and the
  license, and record what changed.
- **Build** — nothing fits. Say what was searched and why each candidate
  failed, then build the new skill: a `skills/<id>/` directory with a
  `SKILL.md` (frontmatter with name and description, then the workflow)
  and a `manifest.json` (id matching the folder, semver version,
  description, defaultEnabled, trigger terms, required capabilities).

## Rules

- Never silently add a skill from outside. An external skill is read,
  vetted, and adapted before it is claimed to work — the same rule as for
  any tool or resource the person shares.
- A skill that duplicates an existing one is not created. The existing
  one is extended instead, with a note about what changed.
- The new skill gets a test that proves it loads (manifest valid, id
  matches its folder, discovered by the library loader). A skill without
  that test is not done.
