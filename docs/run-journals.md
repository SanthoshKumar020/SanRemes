# Run journals

A run journal is a stored, step-by-step record of one routine or agent run:
each tool call in order, with the tool that ran, its input, what it returned,
how long it took, and tokens or cost when the run reported them. Journals are
local-only and free: one JSON file per run under `<data>/run-journals`, newest
first, capped at 200 (the oldest are dropped as new ones arrive).

## What is recorded

Routine runs are journaled automatically when they settle or fail
(`server/automation-reports.ts` calls the recorder). A journal holds the
steps of the run's own thread inside the run's window, across all of its
turns, so a run that waited on the person and continued keeps every step.
Any agent turn can also be journaled on demand with
`POST /api/run-journals/record`.

Each step carries:

- `tool` — the tool that ran, resolved through the bridge name (a bridged
  `use_tool` call reads as the tool it ran), and a plain-language `label`
- `kind` — `read` (looks only), `local` (changes this computer), or
  `external` (can reach outside this machine: sends, publishes, messages,
  external services). Unknown tools count as `external`. The kind is a
  label and a replay hint, never a permission.
- `input` / `output` — the bounded, redacted previews the thread events
  already carry, never raw arguments
- `durationMs`, `outcome` (`ran`, `failed`, `denied`, `running`), and
  `tokens` when the engine reported per-call tokens
- `requestId` when the call went through an approval card

The journal also holds the run's token and cost totals (summed from the
turns' `turn.completed` events; `costUsd` is null when no turn reported a
cost) and its outcome. A journal is `partial` when the recording is
incomplete: a step never completed, or the event file was read mid-history.

Journals build on what already exists and duplicate none of it: thread
events are the raw step record, the usage ledger is the cost record, routine
run history is the run list, workspace checkpoints are file snapshots, and
session receipts are one-off HTML exports. A journal is the durable,
per-run, replayable combination of those.

## Viewing

Automations → **Journals**. The list shows stored journals and ended
routine runs not journaled yet (with a **Record** button). Opening one
steps through its calls: previous/next, or click any step for its input,
output, duration and outcome.

## Replay

**Replay** starts a new turn in the run's own thread with the recorded
steps as its prompt, in order, with their inputs. It is a normal governed
turn: it carries no automation flags, touches no approval setting, and the
bot's usual approval mode applies, so a step that touches the outside
world raises its approval card as usual and nothing is auto-approved. A
journal already replaying refuses a second replay until its turn settles.

After the replay turn completes, reopening the journal shows the
comparison, computed live from the replay turn's events: how many steps
matched, and which were missing, added, or changed (different tool, or
different outcome). Replaying again replaces the previous replay record.

## API

- `GET /api/run-journals` — summaries, newest first, plus unrecorded ended runs
- `GET /api/run-journals/:id` — one journal, with the live replay comparison
- `POST /api/run-journals/record` — `{ runId }`, or `{ botId, threadId, turnId?, title? }`
- `POST /api/run-journals/:id/replay` — start a replay turn
- `DELETE /api/run-journals/:id`

All five are scoped by bot and thread visibility, like the other routes.

## Limits

- A journal keeps at most 500 steps; a run with more keeps the first 500.
- A step's input and output previews are capped at 2,000 characters.
- Per-step tokens appear only when the engine reported them for that call;
  per-step cost is not reported anywhere, so journals never invent one.
- A multi-turn run is journaled from its final settle; if its thread is
  shared with another run (`sameConversation`), only steps inside this
  run's window are kept.
