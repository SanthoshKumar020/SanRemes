# AgentOS systems (v1.8.0)

Original SanRemes logic in `shared/agentos-systems.ts`, shown in Hermes
Studio as an "AgentOS systems — plans & approval gates" section with demo
data. Inspired by publicly described agent-OS concepts (agent companies,
sales pipelines, OS/AI views, voice assistants); no third-party text, packs
or code were copied, and no external repository is imported.

## What is implemented (pure logic + tests)

1. **WhatsApp voice setup plan** — QR pairing steps, test-call script,
   opt-in check, human-handoff keywords/rules. Opt-in only.
2. **Agent company builder** — six roles (CEO, Sales, Marketing, Delivery,
   Finance, Support) with owned outputs and approval scopes, generated from
   one prompt.
3. **Sales pipeline** — stages, lead scoring, follow-up cadence on days
   3/7/14 then stop, suppression list, approval queue for outreach drafts.
4. **Sales-repo integration registry** — seven categories; candidates are
   scored on licence, maintenance, security policy, user base and local
   running. Unknown code is never imported or run.
5. **Film shot packs** — UGC offer, product story and tutorial templates
   built on the existing 6-shot storyboard; render stays gated until all
   shots are approved.
6. **OS views logic** — bot island, crew deck (writer/reviewer/owner
   selection), handoff map edges, round table, studio stations, floor
   bottleneck (longest wait), draft-deck swipe with undo, inbox priority
   with undo tokens, task score, focus zoom.
7. **AI views logic** — provenance Q&A (answers carry source cards, or are
   withheld), wake-voice permission gate, project deep-dive, search-map
   branches, memory constellations (tag clusters), sky library, watchlist
   alerts with source links, broadcast review gate, workflow-conveyor
   approval lock, mission-control next action.
8. **Agent OS dashboard** — aggregation over all agents (state counts,
   tasks, who needs the founder) and never-cut-off model fallback routing:
   unhealthy routes are skipped, paid routes are never used without
   approval, and if nothing is available the task is queued, not dropped.
9. **Voice assistant** — state machine idle → awaiting-permission →
   listening → processing → speaking, with stop winning from every state,
   plus a morning-brief builder.

Also included from the Hermes 1.1 branch: comment-keyword lead magnets
(AUDIT/PACK/VIDEO/STUDENT) and a carousel builder
(`shared/keyword-lead-magnet.ts`); replies are drafts needing approval.

## Honest limits

- These are **plans, gates and pure logic**, not live executors. There is
  no live WhatsApp sender/caller, no microphone capture, no speech
  recognition/synthesis, no video render executor and no auto-send,
  auto-post or auto-pay anywhere in this layer.
- The studio section uses demo data; it does not read your real leads,
  inbox or agents yet.
- Approval gates are enforced in the logic (drafts are returned with
  `approvalRequired`), but a future executor must keep honouring them.
- WhatsApp automation, when connected later, must stay opt-in only and
  follow WhatsApp's terms; voice features must ask mic permission first
  and always show a stop control.
