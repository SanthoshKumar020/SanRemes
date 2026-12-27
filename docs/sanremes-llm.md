# SanRemes LLM (Free, Local)

SanRemes ships its own tiny local model as the free default when no provider
is connected: **SanRemes LLM v2** (2.66M parameters, trained from scratch for
SanRemes help and company tasks). No API key, no sign-in, nothing leaves the
computer.

- Endpoint: `http://127.0.0.1:8792/v1`, model `sanremes-llm-v2`, RAG off.
- The app starts the bundled server (`sanremes-llm-runtime/`, ~9.5 MB of
  weights) automatically when Python 3 with numpy is on the machine.
- Without Python/numpy the provider shows a setup state and offers Copilot
  (free) or Groq instead. It never falls back to a paid provider silently.
- A provider the person already connected keeps priority for new bots; the
  local model is the default only when none of those is ready.
- Honest limits: this is a small specialist, not a general ChatGPT-level
  model. Hard coding, long documents and computer control need a stronger
  provider. Tool actions stay behind the usual approvals; payment, OTP and
  password steps are always the person's.

Remaining bundling step for true zero-setup on every PC: ship an embedded
Python+numpy runtime (or a native inference build) per platform, so the
Python requirement disappears.
