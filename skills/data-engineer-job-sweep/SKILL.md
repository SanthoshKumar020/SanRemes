---
name: data-engineer-job-sweep
description: "Find and apply to Data Engineer roles in Chennai and Bengaluru, fit-checking each role against the candidate profile, duplicate-checking via the LinkedIn compose pane, applying honestly, and logging the application. Use when the user asks for a job sweep, new Data Engineer roles, or to apply to a role on Naukri or LinkedIn."
license: Apache-2.0
compatibility: Naukri + LinkedIn accounts; a private candidate profile (see below)
cost-tier: low
---

# Data Engineer Job Sweep

Find Data Engineer roles, check the fit honestly, apply, and log the
application. The candidate's private facts — years, salaries, accounts,
the do-not-contact list, exclusions — live in the private profile
(`job-hunt-profile.md` in the user skills directory, never committed,
never exported). This skill reads facts from that file and marks
missing facts as gaps. It never invents a number, a metric, or a
credential.

## When to use it, and when not to

Use it when the user asks for a job sweep, new Data Engineer roles, or
to apply to a role on Naukri or LinkedIn. Do not use it for any other
track — new applications go out as Data Engineer only. Do not use it to
decline a role on a skill gap without checking with the user first.

## 1. Read the private profile first

Read `job-hunt-profile.md` for the years, the cities, the salary
figures, the accounts, and the do-not-contact list. If the file is
missing or a fact is absent, stop and ask the user — never fill the gap
from memory.

## 2. Search, then fit-check every role

Search Naukri and LinkedIn for Data Engineer roles in the profile's
cities. Run `scripts/fit-check.py <role-file> <profile.json>` for each
role: it applies the deterministic rules in `references/fit-rules.md`
(experience band, cities, track) and prints FIT or NO FIT with reasons.
Say plainly when a role does not fit. Never decline a role on a skill
gap without checking with the user — a tool the profile says is
hands-on counts as hands-on even when the posting lists it as a gap.

## 3. Duplicate-check via the compose pane

Before applying or messaging anyone, check for prior contact in the
LinkedIn compose pane (see `references/duplicate-check.md`). LinkedIn's
message search is unreliable — it once returned "We didn't find
anything" for a person who had an existing thread, revealed only by
selecting them in the compose pane. A profile showing "Pending, click
to withdraw invitation" means a request already went out.

## 4. Apply honestly, log it

Apply as Data Engineer, with the profile's true years and figures and
Swache-only experience wherever background verification or documents
matter. Never invent resume metrics. Then run
`scripts/log-application.py <ledger> <company> <role> <url> <status>`
to append one row to the applications ledger.

## 5. Outreach rules

Outreach DMs stay in LinkedIn chat — never ask the person to call, and
never ask for their phone number (see `references/outreach-rules.md`).
If LinkedIn's free custom-note quota is exhausted, send the connection
request without a note rather than skipping the person. Check the
do-not-contact list in the private profile before any DM; a listed
person gets logged and no action.

## Safety boundaries

- Never pay for anything, and never submit a payment step.
- Never apply as any track other than Data Engineer.
- Never put a credential, a salary, an address, or a named-person
  blocklist into a skill, a log, or a message outside the private
  profile.
