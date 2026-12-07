---
name: internship-scout
description: "Find roles on public Greenhouse, Lever and Ashby job boards, and pre-screen each application form for blockers — cover letters, essays, how-did-you-hear, anything that stops a quick apply. Use when the person wants roles from a company's public board, or wants to know before starting whether a form is a quick apply."
---

# Internship Scout

Find the role, check the form, then the person applies. The skill finds
and pre-screens; it never logs in anywhere and never submits an
application.

Source: adapted from the Hermes internship-scout plugin pattern
(`aditkole/hermes-internship-scout`), MIT license. The pattern is the idea
only — public boards plus form-blocker pre-screening. The code is
SanRemes's own (`server/internship-scout.ts`).

## Boards

- Public boards only: Greenhouse (`boards.greenhouse.io/<company>`),
  Lever (`jobs.lever.co/<company>`) and Ashby (`jobs.ashbyhq.com/<company>`).
  A role counts when its link matches the board's own job URL pattern;
  board chrome and about pages are skipped, and duplicates collapse.
- No login, no account, no paywalled board. If a board needs signing in,
  say so and stop — the role is not scouted.
- Never fetch a live board to prove the pattern. Fixture board pages in
  `server/internship-scout.test.ts` are the proof; a live board read needs
  the person's explicit go-ahead for that company.

## Pre-screening a form

Read the form's fields — inputs, selects and textareas, with their labels
and whether each is required — and call out the blockers:

- Cover letter required.
- Essay or statement of purpose (a required long-text answer, including
  "why do you want this role").
- "How did you hear about us" when it is required.
- Work authorization or sponsorship questions.
- Portfolio link or upload required, references required, or an assessment
  or timed test before applying.
- Three or more required written answers together count as one blocker,
  even when no single question is an essay.

Only required fields block. An optional cover letter or an optional
"how did you hear" is not a blocker and is not reported as one. A form
with no blockers is a quick apply, about five minutes; each blocker adds
about ten.

## Report

For each role: title, board, location, the form's blockers (or "quick
apply"), and the estimated minutes. Lead with the quick applies. Say
plainly when a form could not be read — a field the parser cannot see is
left out, never guessed at — and when a role's form lives behind a login.

## Not just internships

The boards and the blockers are the same for a full-time hunt, and this
skill transfers directly to it: same companies, same Greenhouse / Lever /
Ashby pages, same pre-screen. Ask for internships or full-time roles and
the search changes; the pre-screen does not.

## What the scout never does

- It never submits an application, creates an account, or uploads a
  resume anywhere. The person applies, in their own browser, from the
  report.
- It never invents a role, a deadline, or a form field. A listing comes
  from the board page's own links; a blocker comes from the form's own
  required fields.
- It never hides a blocker to make a role look quick. A slow form is
  reported as slow.
