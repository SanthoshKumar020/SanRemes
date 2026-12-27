# SanRemes LLM (Free, Local)

SanRemes ships its own tiny local model as the free default when no provider
is connected: **SanRemes LLM v2** (2.66M parameters, trained from scratch for
SanRemes help and company tasks). No API key, no sign-in, nothing leaves the
computer.

- Endpoint: `http://127.0.0.1:8792/v1`, model `sanremes-llm-v2`, RAG off.
- The app starts the bundled server (`sanremes-llm-runtime/`, ~9.5 MB of
  weights) automatically. It uses a Python 3 with numpy already on the
  machine when one is present.
- On Windows x64 with no usable Python, first use downloads the runtime
  automatically, once: the official Python 3.12.8 embeddable package from
  python.org plus the numpy 2.1.3 wheel from PyPI, ~24 MB total, no key and
  no admin rights. Both artifacts are pinned by SHA-256 and verified before
  anything is extracted or run; downloads are accepted only from
  `www.python.org` and `files.pythonhosted.org` over HTTPS. The environment
  installs atomically into `~/.sanremes/sanremes-llm-env` (override with
  `SANREMES_LLM_ENV_DIR`) and is reused after that, fully offline. A failed
  download (for example, no internet on first use) leaves no partial install,
  can be retried, and shows a setup state offering Copilot (free) or Groq
  instead. It never falls back to a paid provider silently.
- On other platforms there is no automatic download yet: without
  Python/numpy the provider shows the same setup state.
- A provider the person already connected keeps priority for new bots; the
  local model is the default only when none of those is ready.
- Honest limits: this is a small specialist, not a general ChatGPT-level
  model. Hard coding, long documents and computer control need a stronger
  provider. Tool actions stay behind the usual approvals; payment, OTP and
  password steps are always the person's.

Remaining bundling step for true zero-setup on every PC: an embedded
Python+numpy runtime (or a native inference build) for macOS/Linux and
Windows ARM64, matching the Windows x64 automatic download above.
