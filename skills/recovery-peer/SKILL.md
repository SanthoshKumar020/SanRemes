---
name: recovery-peer
description: "After a tool keeps failing or a delegated child fails, get one bounded peer-model suggestion — recorded, never auto-applied, and never taking over the turn. Use when the same tool has failed repeatedly or a delegated worker came back failed."
---

# Recovery Peer

A second pair of eyes, once, on a failure — not a retry loop, not a
takeover. The peer suggests; the person or the working agent decides.

Source: adapted from the Nexus Recovery Peer plugin pattern
(https://github.com/rezaaibox-ui/nexus-recovery-peer, MIT license). The
pattern is the idea only — a bounded peer suggestion after repeated
failure. The wording is SanRemes's own.

## When it triggers

Exactly two situations, and nothing else:

- **Repeated tool failure.** The same tool has failed three times in
  the same turn with the same error, or three times across the run on
  the same input. One or two failures are ordinary; the peer is not
  called for them.
- **Failed delegated child.** A delegated worker came back failed, or
  its turn ended without the result it was asked for.

A single failure, a slow tool, a tool that has not been tried yet, and a
disagreement between two good answers do not trigger the peer.

## The bound

- **At most one peer suggestion per failure.** One failed tool gets one
  suggestion; one failed child gets one suggestion. A second failure of
  the same thing does not earn a second peer.
- **The peer never takes over the turn.** It does not run tools, does
  not send messages, does not retry the failed call, and does not
  rewrite the plan. It writes one suggestion and stops.
- **The suggestion is recorded, not auto-applied.** Nothing the peer
  suggests runs until the person or the working agent accepts it
  explicitly. An unaccepted suggestion is a note, not an action.

## The record

Every suggestion is written down before anything is done with it, one
line per suggestion in `recovery-peer-suggestions.jsonl` in the
workspace data dir:

- `failure`: which tool failed (or which child), the error, and how
  many times it failed.
- `peer`: which model was asked, and the suggestion in its own words.
- `applied`: `false` when recorded; set to `true` only with the time
  and the person who accepted it, or left `false` with the reason it
  was declined.

If the record cannot be written, the suggestion is not acted on. A
suggestion with no record is a suggestion that never happened.

## What the peer is asked

The peer gets the failure, the tool's input, and the error — nothing
else. It is asked for exactly one thing: the most likely cause, and the
smallest change that would avoid it. It is not asked to redo the work,
to judge the plan, or to propose a different approach. A suggestion
that proposes a different approach is declined on that ground alone.

## After the suggestion

- If the suggestion is accepted, the working agent applies that one
  change and tries the failed step once more. If it fails again, the
  work stops and goes to the person — no second peer, no auto-retry.
- If the suggestion is declined, the failure and the decline are both
  in the record, and the work stops and goes to the person.
- The peer is never asked about its own suggestion. There is no
  second round.
