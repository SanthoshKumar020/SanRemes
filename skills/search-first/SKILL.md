---
name: search-first
description: "Research-before-coding workflow: search npm, MCP servers, skills, and GitHub for existing tools before writing custom code, then adopt, extend, or build. Use when starting a feature, adding a dependency or integration, or about to write a utility that may already exist."
---

# Search First — Research Before You Code

Search for existing solutions before implementing. Writing code that
already exists is the most expensive way to learn it exists.

Source: adapted from ECC's search-first skill
(https://github.com/affaan-m/ECC), MIT license. The workflow and the
adopt/extend/build decision are kept; the search channels are SanRemes's
own skill library, registry, and connected sources. The wording is
SanRemes's own.

## Trigger

Use this skill when:

- Starting a new feature that likely has existing solutions.
- Adding a dependency or integration.
- The person asks "add X functionality" and you are about to write code.
- Before creating a new utility, helper, or abstraction.

## Workflow

### 0. Tool availability preflight

Check the search channels before relying on them; report skipped channels
honestly. A channel that was never checked is not a channel with no
results.

### 1. Need analysis

Define what functionality is needed. Identify language and framework
constraints. A need written as "something that does X" will match
everything and decide nothing — write the need as the behaviour, the
inputs, and the outputs.

### 2. Parallel search

Search the channels in parallel:

| Channel | What it answers |
| --- | --- |
| SanRemes skill library (`skills/`) | Is there already a skill for this workflow? |
| System registry (Team page → Registry) | Is there a System or skill with this covered, and what does it depend on? |
| npm / PyPI | Is there a maintained package? |
| MCP servers | Is there a connected server that already does this? |
| GitHub / web | What do other people use, and what do they complain about? |

### 3. Evaluate

Score candidates on functionality, maintenance, community, docs, license,
and dependencies. A candidate fails on any one of these:

- Unmaintained: no release or commit in a year, with open issues piling
  up.
- License unclear or incompatible.
- Pulls in a dependency tree wildly larger than the problem.
- No evidence anyone runs it in production.

### 4. Decide

| Decision | When |
| --- | --- |
| Adopt as-is | It does the job, it is maintained, and its license is clear. |
| Extend / wrap | It does most of the job, and the gap is small and well-bounded. |
| Build custom | Nothing fits, or the fit is worse than the build. Say what was searched and why each candidate failed. |

## Rules

- Never silently add a dependency. A new dependency needs a reason, a
  license check, and a review of what it pulls in — and the person's
  go-ahead when it changes what the project ships.
- A search that finds nothing is reported as a search that found nothing,
  with the channels checked. "Nothing exists" without the search is a
  guess.
- Adopted code is read before it is used, and adapted to this setup
  before it is claimed to work. The same rule as for any tool or resource
  the person shares.
