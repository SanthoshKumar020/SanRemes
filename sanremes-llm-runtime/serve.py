"""SanRemes LLM local server entry (bundled with the app).

Serves the v2 checkpoint on 127.0.0.1:8792, RAG off. Needs Python 3 + numpy.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from sanremes_llm.model import load_checkpoint
from sanremes_llm.server import serve

ROOT = os.path.dirname(os.path.abspath(__file__))

if __name__ == "__main__":
    ckpt = os.environ.get("SANREMES_LLM_CKPT", os.path.join(ROOT, "checkpoints", "v2-final"))
    port = int(os.environ.get("SANREMES_LLM_PORT", "8792"))
    model, tok, _ = load_checkpoint(ckpt)
    serve(model, tok, host="127.0.0.1", port=port, rag_index=None,
          model_name="sanremes-llm-v2")
