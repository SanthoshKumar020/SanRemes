# Advisor Mode

A small local model advises; the big model executes. The decider — the part of
SanRemes that makes the small fast calls (which tier a turn is, who answers in a
room, which emails matter) — can run on a model pulled in Ollama on this
machine, with no key and no account. The main model still does the work.

## Turning it on

1. Install Ollama and start it (`ollama serve`, or the Ollama app).
2. Pull a small model: `ollama pull qwen3.5:4b`. A 4B quant fits a 7.2 GB laptop
   beside the app; anything under ~4B parameters is the right size for
   classifying, not for writing.
3. Settings → AI & models → Routing and extraction → provider → **Ollama
   (local)**, then type the model name (`qwen3.5:4b`) and Test. The address field
   is blank by default: `http://127.0.0.1:11434`.

## What it advises

Every decider seam, unchanged in shape: `turnRoute` (the auto-router's
simple/complex call), `roomRouting`, `inboxTriage`, and a bot's own `decide`
tool call. An answer under the 0.6 confidence threshold is ignored exactly as a
hosted decider's would be, and the deterministic rules decide instead.

## How it degrades

- Ollama not running, or the model not pulled: the call fails `unreachable`
  and the turn falls back to the deterministic classifier. Nothing waits on it;
  the decider's own timeout bounds the call.
- A small model answers badly: `parseChatResponse` rejects answers that don't
  match the question shape, and the threshold rejects low-confidence ones.
- Ollama is chosen alone, like a custom gateway: while it is the provider, no
  hosted key is consulted for decisions.

## Limits

- The local backend asks for plain JSON objects, not a strict schema: small
  local models rarely honour strict `json_schema`, while Ollama honours
  `json_object`. Answers are still validated against the question shape.
- No model discovery: type the pulled model's name. `ollama list` shows what
  is pulled.
- The local model only decides. It never runs a turn: the auto-router's
  execution candidates are unchanged.
- The address must be this machine over plain http, or https anywhere, the
  same rule as every other decision endpoint.
