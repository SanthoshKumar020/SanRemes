---
name: hermes-whiteboard
description: "Turn free-form notes into groups, owners and actions. Use when the person pastes rough notes — a brainstorm, a planning dump, a list of loose thoughts — and wants them sorted into groups with owners and next actions."
---

# Hermes Whiteboard

Rough notes in, groups with owners and actions out. Headings become
groups; marked lines become actions; an action nobody owns is flagged
instead of silently assigned.

Source: adapted from the Hermes Whiteboard plugin pattern
(`Adolanium/hermes-whiteboard`), MIT license. The pattern is the idea only
— notes into groups, owners, actions. The code is SanRemes's own
(`server/note-groups.ts`). The drawing whiteboard in
`server/whiteboard/` is a different thing — sticky notes and shapes on a
canvas — and this skill does not touch it.

## Grouping

- A `#` heading (or a `Topic:` / `Group:` / `Theme:` line) starts a
  group; lines under it belong to that group until the next heading.
- Lines before the first heading land in an "Ungrouped" group, so nothing
  is dropped silently.
- A group with no items is left out of the result.

## Owners and actions

- An owner is read from `(owner: Name)`, `[owner: Name]`, an `@Name`
  mention, or a `Name: do this` prefix. Only one owner per line; the
  first marker wins.
- A due date is read from `(due: …)` or `[due: …]` and kept as written —
  never reinterpreted into a date.
- A line is an action when it is a checkbox (`- [ ]` / `- [x]`), starts
  with `TODO:` or `ACTION:`, or names an owner. Everything else is a
  plain note, kept in its group but not counted as an action.
- Actions with no owner go in a "Needs an owner" section. Never invent
  an owner from context: if nobody was named, say so.

## Meeting notes go elsewhere

Notes that look like a meeting record — an `Attendees:` line plus
`Decisions:` / `Action items:` / `Transcript:` — are refused here. The
meeting companion (`server/meetings/companion.ts`) already records
decisions, action items with owners and open questions from meetings,
and the meeting-follow-up skill extracts them. Send meeting notes there;
do not re-derive them through this skill.

## Report

Render the grouped notes as Markdown: one section per group, owners and
due dates inline, done items checked, then the "Needs an owner" section
when there is one. Ask the person who owns the unowned actions before
filing the result anywhere; do not file it unasked.
