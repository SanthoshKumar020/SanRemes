# SanRemes LLM runtime (bundled)

SanRemes' own tiny local specialist model (v2, 2.66M params), trained from
scratch for SanRemes company/help tasks. Free, runs on this computer, no API
key. It is not a general ChatGPT-level model; hard work should escalate to a
cloud provider the person chose. Tool actions stay behind SanRemes approvals.

`serve.py` needs Python 3 + numpy on the machine; the app starts it
automatically when available and otherwise shows a setup state. Weights:
`checkpoints/v2-final/` (~9.5 MB). RAG is off by default.
