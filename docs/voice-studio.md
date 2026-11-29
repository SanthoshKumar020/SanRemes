# Hearing through VoiceStudio (optional, off by default)

VoiceStudio is a separate, heavy voice app (text-to-speech, voice cloning,
transcription) that runs on its own on this computer. SanRemes can use it as
an optional external hearing engine: when it is chosen, the page recorder
sends each recorded clip to the VoiceStudio running on this computer and gets
the words back. Nothing else about SanRemes changes, and VoiceStudio is never
bundled, embedded, or started by SanRemes.

## Honest cost

VoiceStudio is heavy and GPU-hungry. Its first speech generation downloads
about 2.3 GB of model weights, and it wants a capable machine. If the machine
struggles, leave it off and keep the built-in hearing (Fish Audio / ElevenLabs
Scribe). SanRemes works fully without it.

## Setup

1. Install and run VoiceStudio separately (its own app, its own installer).
   It listens on `http://127.0.0.1:3900` by default.
2. In VoiceStudio's Model Catalogue, accept the licence for the default
   OmniVoice weights before using its API — from v0.5.7 the API and MCP
   server refuse with a licence error until that is done. The default weights
   are CC-BY-NC (non-commercial).
3. In SanRemes, Keys → Voice → "Hear me with VoiceStudio" → turn it on.
   The address defaults to `http://127.0.0.1:3900`; the model defaults to the
   first engine VoiceStudio reports as installed. The setting shows whether
   VoiceStudio is answering.

Only loopback addresses are accepted (`localhost`, `127.*`, `::1`, plain
`http`). Anything else is refused and the default is kept, so a SanRemes
setting can never point hearing at another computer.

## What SanRemes does with it

- Transcription only, over plain HTTP: `POST /v1/audio/transcriptions`
  with the recorded clip as `speech.wav` in a multipart form.
- Discovery before that: `GET /.well-known/voicestudio-speech`, then
  `GET /v1/models` to learn which engines are installed.
- SanRemes does **not** speak VoiceStudio's MCP server, does not generate
  speech through it, and does not use its native dictation control (port
  3902 is retired in the Electron app — do not build against it).

## Verified vs assumed (checked 2026-11-30, no VoiceStudio ran here)

Verified against VoiceStudio's public repository and docs (`docs/speech-platform.md`,
`docs/mcp.md`, main branch):

- The discovery document, `GET /v1/audio/capabilities`, and the protocol
  name `voicestudio.speech.v1`.
- `POST /v1/audio/transcriptions` is OpenAI-compatible and takes a file;
  `GET /v1/models` lists installed engines as OpenAI-compatible aliases.
- The MCP server is Streamable HTTP at `POST /mcp/` with tools
  `generate_speech`, `clone_voice`, `describe_voice`, `design_voice`,
  `transcribe`, `list_voices`, `list_personalities`, `list_languages`,
  `check_health`; loopback clients need no credential.
- The licence-acceptance requirement from v0.5.7, the CC-BY-NC default
  weights, and the AGPL-3.0 licence of the VoiceStudio app itself.
- ASR engines include WhisperX, Faster-Whisper (default installed), MLX
  Whisper, Parakeet, Moonshine, FunASR, Sherpa-ONNX, plus configured
  OpenAI-compatible servers.

Assumed, not verified against a running backend — the client is written to
cope if either is wrong:

- The transcription `model` field accepts an installed-engine id from
  `GET /v1/models`. SanRemes sends the configured model, else the first id
  from `/v1/models`, else omits the field entirely.
- The JSON reply carries the words in `text`. A reply with no `text` is
  treated as "heard nothing" and returns an empty string.

## Verification

```sh
# Unit tests for the client (stubbed fetch, no VoiceStudio needed)
pnpm exec vitest run server/tts/voicestudio.test.ts src/lib/speech.test.ts

# Against a real running VoiceStudio, check the setting's status line in
# Keys → Voice, then dictate one line and confirm it lands in the composer.
```

## Licence note

VoiceStudio is AGPL-3.0, which forbids embedding it in Apache-2.0
SanRemes. That is why it stays an external service SanRemes calls, never
code in this repository. See `THIRD_PARTY_NOTICES.md` §3 and §8.
