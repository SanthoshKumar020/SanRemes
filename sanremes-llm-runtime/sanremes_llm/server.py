"""Stdlib-only OpenAI-compatible inference server.

POST /v1/chat/completions   GET /v1/models   GET /health

RAG (optional): if a TfidfIndex is passed, top-k docs chunks are retrieved
for the user message and injected into the system context. Disable per
request with JSON field "rag": false or header "X-SanRemes-RAG: off".
Response includes "sanremes_rag": {"used": bool, "sources": [...]} so
clients can see whether retrieval fired.
"""
import json, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from .generate import chat_reply
from .data import SYSTEM

MODEL_NAME = "sanremes-llm-tiny"

def make_handler(model, tokenizer, rag_index=None, model_name=MODEL_NAME):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _json(self, code, obj):
            body = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path.rstrip("/") in ("/v1/models", "/models"):
                self._json(200, {"object": "list", "data": [
                    {"id": model_name, "object": "model", "owned_by": "sanremes"}]})
            elif self.path.rstrip("/") == "/health":
                self._json(200, {"status": "ok", "model": model_name,
                                 "rag": rag_index is not None})
            else:
                self._json(404, {"error": {"message": "not found"}})

        def do_POST(self):
            if self.path.rstrip("/") not in ("/v1/chat/completions", "/chat/completions"):
                return self._json(404, {"error": {"message": "not found"}})
            try:
                req = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
                messages = req.get("messages", [])
                system = next((m["content"] for m in messages if m.get("role") == "system"), SYSTEM)
                user = next((m["content"] for m in reversed(messages) if m.get("role") == "user"), "")
                if not user:
                    return self._json(400, {"error": {"message": "no user message"}})
                rag_on = rag_index is not None and req.get("rag", True) is not False \
                    and self.headers.get("X-SanRemes-RAG", "").lower() != "off"
                hits = rag_index.search(user, k=int(req.get("rag_k", 3))) if rag_on else []
                if hits:
                    ctx = "\n".join(h["text"][:280] for h in hits)
                    system = f"{system}\nContext from SanRemes docs:\n{ctx}"
                reply = chat_reply(
                    model, tokenizer, user, system=system,
                    max_new=int(req.get("max_tokens", 90)),
                    temperature=float(req.get("temperature", 0.0)),
                    top_p=float(req.get("top_p", 0.95)))
                self._json(200, {
                    "id": "chatcmpl-sanremes-local", "object": "chat.completion",
                    "created": int(time.time()), "model": model_name,
                    "choices": [{"index": 0, "finish_reason": "stop",
                                 "message": {"role": "assistant", "content": reply}}],
                    "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
                    "sanremes_rag": {"used": bool(hits),
                                     "sources": [h["source"] for h in hits]}})
            except Exception as e:  # honest error surface
                self._json(500, {"error": {"message": str(e)}})
    return Handler


def serve(model, tokenizer, host="127.0.0.1", port=8791, rag_index=None,
          model_name=MODEL_NAME):
    server = ThreadingHTTPServer(
        (host, port), make_handler(model, tokenizer, rag_index, model_name))
    print(f"sanremes-llm serving {model_name} at http://{host}:{port}/v1 "
          f"(rag={'on' if rag_index else 'off'})", flush=True)
    server.serve_forever()
