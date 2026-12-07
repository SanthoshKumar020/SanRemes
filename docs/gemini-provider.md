# Gemini (API) provider

Gemini as a first-class provider, on the free tier: a no-card Google AI Studio
key runs the agent brain for $0 within Google's unpublished per-project
free-tier limits. Paid Gemini tiers exist but are never the default.

## Setup

- Get a key at https://aistudio.google.com/apikey (any Google account, no
  billing account, no card) and save it in Settings → AI & models →
  Providers, in the Gemini card — or set `GEMINI_API_KEY` on the server.
  `GOOGLE_API_KEY` works too, on the instance or the server.
- The provider ships as the `gemini` instance in the default fleet. It needs
  nothing installed: no CLI, no subscription.
- Test the key in Settings: the key test calls the model list with it.

## Models

- Default: `gemini-3.8-flash` (free tier).
- Also offered free: `gemini-4-hydrogen`, `gemini-3.5-flash-lite`.
- Paid only, labelled `(paid)` in the picker and never the default:
  `gemini-4-carbon`, `gemini-4-neon`. Using one needs a billing-enabled key;
  its paid-tier prices are in `server/model-manifest/model-manifest.json`.
- The list is dynamic: the driver fetches it from the API (`GET /models`)
  whenever a key is present, so Google's model churn (renames, deprecations)
  does not need an app release. The built-in list is only the fallback when
  no key is saved or the list cannot be read. Non-chat models (embeddings,
  image, live voice, video) and deprecated `gemini-4-argon` are filtered out.

## Thinking levels

Each model offers Low / Medium / High effort, per task, via the picker or a
mid-task model switch. The driver sends it as `reasoning_effort`, which
Google maps to its `thinking_level`. Thinking tokens count against free-tier
quota, not money — Low stretches the day's quota further. Usage (including
cached input tokens) is reported on the completed turn and into run journals.

## Rate limits and fallback

The free tier rate-limits (HTTP 429). The driver retries a 429 up to three
times with backoff first. If it still refuses, the turn fails with a plain
message ("the free tier hit its rate limit…") and the failure is recorded as
the engine's usage limit, so the harness holds the Gemini instance and the
next turn falls over to a backup provider the person configured — the same
takeover any other limited engine gets. A later turn that works on Gemini
clears the hold. With no backup configured the turn just fails with that
message and Gemini is tried again next time.

## Tool calls and run journals

Tool calls run through the shared chat runtime, like every other API
provider: the model returns function calls, the harness executes them locally
with the normal approval cards, and each call is a typed step in the
conversation's runtime events, which is what run journals record. The
system prompt and tool definitions stay byte-identical and first in every
request of a session, so Google's implicit context caching (free on the free
tier for these models) applies.

## Transport

The driver (`server/drivers/gemini.ts`) speaks Google's OpenAI-compatible
endpoint (`https://generativelanguage.googleapis.com/v1beta/openai/`), not
the `@google/genai` SDK's Interactions API. That endpoint is Google's
documented path for OpenAI-shaped clients and supports the pieces SanRemes
needs — chat completions, streaming, function calling, model listing, and
`reasoning_effort` → `thinking_level`. Using it keeps the provider on the
shared, tested turn loop (tool mounting, approvals, retries, run-journal
events) that every other API provider uses, instead of duplicating that loop
against the SDK's native wire format. If Google retires the compatibility
endpoint, the driver is the place to re-point at the native API.

## Not included

- Gemini CLI: retired for free/Pro/Ultra tiers on 2026-06-18; the CLI driver
  (`geminiAgent`) stays enterprise-only and opt-in.
- Veo / Flow video and Nano Banana images: paid-only, no free tier.
- Gemini Live voice: the machine has no microphone or camera.
- Search grounding: not available on the free tier. The agent's own web-fetch
  tool is the free path to live facts.
- Batch API and explicit context caching: paid-tier only.
