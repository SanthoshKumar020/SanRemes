---
name: skill-stocktake
description: "Audit the skill library for quality: manifests, frontmatter, trigger terms, Registry health, and stale or duplicated skills. Supports Quick Scan (changed skills only) and Full Stocktake (the whole library). Use when auditing skills, or when the library feels stale, duplicated, or untrustworthy."
---

# Skill Stocktake

Audit the skill library using a quality checklist and judgment. Two modes:
Quick Scan for recently changed skills, and Full Stocktake for a complete
review.

Source: adapted from ECC's skill-stocktake skill
(https://github.com/affaan-m/ECC), MIT license. ECC audits Claude skills
under `~/.claude/skills/` with a results file; SanRemes audits its own
`skills/` library and Registry health. The two modes and the checklist
are kept; the paths and the checks are SanRemes's own.

## Scope

The audit targets, relative to the repository root:

| Path | Description |
| --- | --- |
| `skills/` | Bundled skills (all of them) |
| Team page → Registry | The versioned catalog: Systems and skills with dependencies and health problems |

At the start, the audit explicitly lists which paths were found and
scanned. A path that was not scanned is reported as not scanned, never
assumed clean.

## Modes

| Mode | Trigger | Duration |
| --- | --- | --- |
| Quick Scan | Only changed skills, since the last stocktake | Minutes |
| Full Stocktake | The whole library | Longer; run it when the library feels stale |

## Quality checklist

For each skill:

- **Manifest valid** — id matches its folder, version is semver,
  description and name are non-empty, trigger terms are present,
  `defaultEnabled` is a boolean. `parseSkillManifest` is the judge, not
  memory.
- **Frontmatter present** — `SKILL.md` starts with `---` frontmatter
  carrying name and description.
- **Trigger terms honest** — the terms name what the skill actually does.
  Terms that promise a workflow the skill does not contain are removed.
- **Attribution kept** — an adapted skill names its source and license.
  An adapted skill without attribution is a finding, not a style issue.
- **No duplication** — two skills covering the same workflow is a finding.
  The audit names the overlap and recommends which one survives.
- **Dependencies resolve** — a skill with `dependsOn` has its
  dependencies present in the Registry at a matching version. The
  Registry's health report is the evidence.
- **No stale instructions** — references to tools, commands, or services
  that no longer exist are findings. A skill pointing at a dead command
  misleads every bot that loads it.
- **SkillSpector gate recorded** — a skill installed or enabled after
  v0.1.28 carries a `skillspector` record in its manifest: clean, findings,
  or unscanned. A skill with blocking findings (DO_NOT_INSTALL) that is
  enabled anyway is a finding; a skill with no record at all is reported as
  unscanned, never assumed clean.

## Reporting

For each finding: the skill, the check that failed, the evidence, and the
fix (edit, merge, archive, or delete). Findings are grouped by skill,
not by file order, so one skill's problems are read together.

A stocktake ends with a verdict per skill — keep, fix, merge, or archive
— and the list of what changed since the last stocktake. Archived skills
are not part of the live inventory: they are moved out of `skills/`, not
left in place with a comment saying they are dead.

## Rules

- The audit reads the library; it does not rewrite it mid-audit. Fixes
  are listed first, applied after, with the person's go-ahead for merges
  and deletions.
- A skill the audit cannot load is a finding, not a skipped file. The
  loader's error is the evidence.
- Quick Scan covers changed skills only, but a changed skill's
  dependencies are checked too — a manifest edit can break a skill that
  did not change.
