---
name: operator-approval-loop
description: "Approval contract for agent-drafted outbound messages: every draft is filed, a human operator approves or rejects the exact text, and a delivery ledger proves what went out. Use when an agent drafts messages to external counterparties and a human must approve each send."
---

# Operator Approval Loop

An agent that talks to external counterparties should never send on its
own judgment, and should keep the operator informed internally. Every
outbound draft is filed as an obligation, an operator decides on the exact
text, and a delivery ledger proves what went out.

Source: adapted from ECC's operator-approval-loop skill
(https://github.com/affaan-m/ECC), MIT license. ECC's contract is a
SQLite reference with hashed drafts, epoch-keyed decisions, claims, and
receipts; SanRemes's equivalent is the approval card, Needs you, and the
admin activity log. The contract below is written in those terms. The
wording is SanRemes's own.

## When to use

- An agent drafts replies to customers, suppliers, investors, or partners
  in a shared channel, email, or chat, and a human must approve before
  send.
- You need an audit trail that links each sent message to the exact draft
  text, the operator who approved it, and the decision time.
- You have seen a stale approval release a rewritten draft, or two workers
  deliver the same approved message twice.
- Drafts keep re-asking counterparties for facts the ledger already holds.

## How it works

### Objects

| Object | Meaning in SanRemes |
| --- | --- |
| Obligation | One thing owed to a counterparty. Status moves `drafted`, then `approved` or `rejected`, then `sent`. |
| Draft | The exact draft text, with a hash of that text and where it is going (platform, channel, thread, person). One per obligation, replaced on re-file. |
| Decision | An operator's approve or reject, recorded with the operator, the time, and the draft version it was made against. |
| Approval snapshot | The immutable record: decision, exact text and hash, destination. A missing snapshot cannot grant a send. |
| Delivery | A ledger row proving one send for one (obligation, decision) pair. |

### Filing a draft

1. Clean inputs. Strip control characters; collapse whitespace in
   single-line fields. A draft carries the counterparty, the channel, and
   the exact text — nothing else rides along.
2. File the draft and its hash. The hash is what the approval binds to:
   if the text changes after approval, the approval no longer applies.

### Deciding

The approval card lists obligations with status `drafted`. Approve or
reject writes a decision carrying the draft version it was made against.
A decision whose version does not match the current draft is stale and
must not release anything. A stale approval never releases a rewritten
draft — the operator approves the new text or nothing goes out.

### Delivering

1. Discover bound approved drafts. Discovery is not permission: the
   send is allowed only when the current approved version, exact text,
   hash, and full destination match the snapshot.
2. Send once. The delivery is recorded with the coordinate (where it
   went) and the decision it came from. Identical completion is a
   no-op; a conflicting coordinate fails.
3. Exceptions, timeouts, or a worker dying mid-send leave a blocked
   attempt, recorded as unknown. Unknown attempts never expire, reopen,
   auto-retry, or allow another decision to bypass them. An absent
   receipt is not proof of non-delivery — reconcile with evidence before
   sending again.

The guarantee is one dispatch attempt per approved decision, not
exactly-once external delivery. A crash after the send starts but before
the receipt is recorded can leave zero confirmed sends and a held claim.
Releasing that for a new attempt needs fencing the original send and
verifying what the provider actually did; this skill provides no such
retry.

### Time-boxed auto-approval (optional, off by default)

A draft may carry an auto-send time. A sweep approves drafts whose time
has passed — but only drafts the operator has already allowed to
auto-send, and only for the exact text approved. Automatic approval is
never enabled or expanded silently, and a draft that changed after its
auto-send was set does not go out.

## Invariants

- Never regenerate text for transport, and never reread a mutable draft
  to send it. The sent text is the approved snapshot's text.
- Never alter already-approved external text to append workflow metadata
  (receipts, footers, tracking). Internal receipts stay internal.
- Rejected drafts never enter the send path. They are reported for
  manual handling.
- While a send is in flight, hold new edits or revocation for
  reconciliation. This serializes changes instead of pretending to recall
  an in-flight message.
