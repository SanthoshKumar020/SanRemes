---
name: penguin
description: "Convert times between IANA timezones and find the overlap window a whole meeting shares, deterministically — no guessing, and DST gaps and folds are flagged, not silently resolved. Use when the person asks what time something is in another zone, or when a meeting can happen across profile-local teams."
---

# Penguin

Timezone maths, done deterministically. Every conversion goes through the
IANA database (`server/penguin.ts`); nothing here asks a model to guess an
offset, and nothing silently picks one side of a DST change.

Source: adapted from the Hermes Penguin plugin pattern
(`Crystal32378/hermes-penguin`), MIT license. The pattern is the idea only —
deterministic conversions plus whole-meeting overlap windows. The code is
SanRemes's own (`server/penguin.ts`).

## Conversions

- One instant, rendered in each zone: the wall time plus that zone's offset
  at that instant. Offsets follow DST — New York is UTC−5 in January and
  UTC−4 in July — because the IANA database says so, not because anyone
  remembered.
- A wall time in a zone, resolved to UTC. Three outcomes, and only three:
  one instant (`ok`), no instant (`gap` — the hour spring forward skips),
  or two instants (`ambiguous` — the hour fall back repeats, earliest
  first).
- An unknown zone name is refused, never guessed at. Zone names are IANA
  names (`Asia/Kolkata`, `America/New_York`, `Europe/London`); a city or a
  GMT offset on its own is not a zone.

## Overlap windows

- Give one date and each attendee's work hours in their own zone. The
  overlap is the intersection of everyone's window, in UTC, with each
  attendee's window beside it so anyone can check the maths.
- A work window that starts in a DST gap, or lands twice in a fold, is
  flagged and left out of the intersection. The result says which attendee
  and which wall time could not be placed, and offers no overlap rather
  than a wrong one.
- No overlap is a result, not an error: it means those work hours share no
  window on that date, and the per-attendee windows show how far apart
  they are.

## What Penguin never does

- It never resolves a gap or a fold by picking a side. The person picks,
  with both instants (for a fold) or the nearest valid time (for a gap)
  shown.
- It never converts from a bare offset (`UTC+5:30`) as if that were a zone:
  an offset has no DST rules, so a conversion from one can be wrong by an
  hour half the year.
- It never schedules, invites, or writes to a calendar. It answers "when",
  and the Google Calendar Agenda (Batch F) is what reads the day's events.
