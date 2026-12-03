# Langfuse latency traces

SanRemes can send one masked trace per booked turn to Langfuse Cloud (or a
self-hosted Langfuse server), so you can see how long turns take and what
they cost in tokens. Nothing is recorded today without this: the switch is
off by default, and with it off nothing loads and nothing is sent.

## Turning it on and off

**Settings → General → Privacy → Langfuse latency traces.** The switch alone
is not enough: tracing also needs your Langfuse project's public key and
secret key, saved in the fields below the switch. With the switch on but no
keys saved, nothing is sent. The keys are stored with the rest of the app's
settings, and the app never shows them back: Settings only reports whether
each key is saved.

The **Langfuse server** field is blank by default, which means Langfuse
Cloud (`https://cloud.langfuse.com`). Put a self-hosted server address there
to send traces to your own Langfuse instead.

## What a trace holds

One turn sends a single batch to `{server}/api/public/ingestion`, with two
events:

- A `trace-create` named `sanremes-turn`, stamped with the turn's start time.
  Its metadata holds the driver, the model, the trigger's kind (`owner`,
  `routine`, `user`, `managed-agent` or `cloud-job`), the input and output
  token counts, the cached input tokens when the turn had any, and the cost
  in dollars when the turn had one.
- A `generation-create` on that trace, with the turn's start and end times,
  the model, and usage of `{ input, output }`. Its input and output are both
  the literal string `[masked]`.

The send uses HTTP Basic auth with the saved public and secret keys, has a
5-second timeout, and never blocks the turn: a failed send is dropped
silently, and the turn carries on.

## Never sent

- Message text, prompts, model output, or file contents. The trace's input
  and output are always `[masked]`.
- Names of bots, files, people, routines, or accounts; bot, thread,
  conversation, or computer ids.
- Emails. A user trigger's email is never included: only the trigger's kind
  is sent.
- The keys themselves, or anything derived from them.

## Turning it off

Switch it off in Settings and the app stops sending at once. Traces already
sent stay in the Langfuse project until you delete them there; SanRemes
keeps no copy.
