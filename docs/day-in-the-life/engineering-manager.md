# A day in the life: engineering manager

How an engineering manager runs the team in SanRemes: the bots do the
reading — reviews, pipelines, incidents — and the manager does the deciding.
No bot merges, deploys, or pages anyone on its own.

## The team

Build the team once, on the **Team** page (rail: **Team**, segment **Bots**).
Start from the agency bot templates:

| Bot | Template | Does |
| --- | --- | --- |
| Review | Code reviewer | Reviews a diff and says what would block it |
| Data Engineer | Data engineer | Pipelines and lakehouses: medallion layers, contracts, lineage |
| Bedrock | Backend architect | Service design and the trade-offs in it |
| Pixel | Frontend developer | The UI side of a change |
| Cortex | AI engineer | Model and agent work, with the evals to prove it |
| Relay | DevOps automator | CI, deploys, and the automation around them |
| Index | Database optimizer | Slow queries and the schema behind them |
| Manual | Technical writer | Docs that match the code, not the code as remembered |

Attach the **Code Review** System to Review's chats — it is the prebuilt
checklist for a review (objective, instructions, context, output format),
so every review comes back in the same shape and nothing is reviewed twice
by accident. Systems live on the Team page under the **Systems** segment;
attaching one to a chat is one click. The **Registry** segment next to it
lists every System and skill with its version and dependencies, read-only.

## Morning: the queue

1. Open **Home**. What moved overnight: merged, failed, waiting.
2. Open **Needs you**. Approvals a bot cannot give — a merge, a deploy, a
   pager handover — sit here until a person makes them. Work it top to
   bottom before the standup, so the standup is about decisions already
   made, not decisions still waiting.
3. Ask Review for the overnight diffs: "Review the three open PRs. What
   blocks each one, in order?" It reads the diff; you decide the merge.
   A review that says "looks good" without saying what it checked is not a
   review — ask it what it checked.
4. Ask Relay for the build: "What failed overnight, and is it flaky or
   real?" Flaky gets one retry and a note; real gets an owner before noon.

## Midday: design and incidents

- **Design (one decision at a time).** Give Bedrock one decision and the
  constraints: "Design the retry policy for the billing webhook. At-most-once
  delivery, idempotency keys, no duplicate charges." It returns the design
  and the trade-offs; you pick. A design with no trade-offs listed is a
  design that has not been thought through.
- **Data Engineer health.** Ask Data Engineer: "Which tables missed their freshness
  SLA today, and which downstream reads them?" Bronze, Silver, Gold — a
  Gold consumer never reads Bronze directly, and a missed SLA in Silver is
  a data-quality conversation, not a re-run.
- **Incidents.** When one lands, ask Index first ("What is the slow query,
  and what changed?") and Relay second ("What deployed just before it?").
  The bot finds; the manager declares. The incident chat stays one thread
  per incident, so the timeline is readable afterwards.

## Afternoon: the review and the close

- **Code review (daily).** Review with the Code Review System attached:
  "Review this diff for correctness first, then for the team's conventions."
  Correctness before style, always. If Review and Data Engineer disagree about a
  data change, the disagreement itself goes in the PR comment — a silent
  tie-break is a bug waiting for production.
- **Docs.** Ask Manual: "Update the runbook for this change." Docs that do
  not match the code are worse than no docs; Manual's job is to make them
  match.
- **End of day.** Open Needs you once more and clear it. A deploy approval
  left overnight is a deploy that happens without its approver awake — say
  so in the thread, or decide it before you go.

## Traces: what actually happened

Open **Settings → AI & models → Spending** and the trace view in the Usage
section. Every turn leaves a structured trace — which bot, which tools, how
many tokens, what it cost — and the traces export as CSV. When a review
goes wrong, the trace is where you look first: what the bot actually read
is usually more useful than what it claims it read. A turn that stalls is
stopped by the watchdog instead of spinning, and the stalled turn is kept so
it can be resumed rather than re-typed.

## Spending: what the day costs

The same Spending page is the usage summary: tokens and cost per bot, per
day and per month, against the caps you set. Caps warn at 80% and refuse new
work when reached. Free and local models cost $0 and are tracked as tokens
only — the dollars are never invented. Review and Data Engineer are the heavy
bots; if either doubles week on week, the cause is usually a System that
asks for the whole file instead of the diff. Tighten the System, not the cap.

## When something needs a person

- **A merge, a deploy, or a rollback.** Only you approve. The bot prepares;
  the decision is yours.
- **Two bots disagree.** The disagreement goes in the thread, with both
  reasons. Never let one bot silently overrule another.
- **A card asks for a sign-in or a secret.** Secrets are never pasted in
  chat. The card collects them through the secure flow; the value is never
  written into the conversation.
