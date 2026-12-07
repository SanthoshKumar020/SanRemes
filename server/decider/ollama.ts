// A local Ollama server as the decision model: no key, no account, the model the person pulled. Ollama's
// OpenAI-compatible routes take no key, and a default install answers on this machine only. Small local models
// rarely honour a strict JSON schema, so the request asks for plain JSON objects and the answers are validated
// the same way as every other chat backend's.
import { keySafeUrl } from "../provider-key-check.ts";
import { ollamaOrigin } from "../drivers/ollama.ts";
import { chatRequestBody, parseChatResponse } from "./openrouter.ts";
import { questionsFit, refusal } from "./jev.ts";
import type { BackendRequest, BackendResult, DeciderBackend, DeciderQuestion } from "./types.ts";

/** Where `ollama serve` listens unless OLLAMA_HOST says otherwise. */
export const OLLAMA_DECIDER_BASE_URL = "http://127.0.0.1:11434/v1";
/** The model the docs suggest pulling first; a 4B quant fits a 7.2 GB laptop beside the app. */
export const OLLAMA_DECIDER_MODEL = "qwen3.5:4b";

/** The chat endpoint for a saved or default address, or null when the address is not this machine over plain http or https anywhere. */
export function ollamaEndpoint(baseUrl?: string | null): URL | null {
  return keySafeUrl(ollamaOrigin(baseUrl?.trim() || OLLAMA_DECIDER_BASE_URL), "v1/chat/completions");
}

/** OpenRouter's chat body with plain JSON objects instead of a strict schema. */
export function ollamaRequestBody(state: unknown, questions: Record<string, DeciderQuestion>, model: string) {
  return { ...chatRequestBody(state, questions, model), response_format: { type: "json_object" } };
}

async function decide(request: BackendRequest): Promise<BackendResult> {
  const endpoint = ollamaEndpoint(request.baseUrl);
  if (!endpoint || !questionsFit(request.questions)) return { ok: false, reason: "misconfigured" };
  const model = request.model?.trim() || OLLAMA_DECIDER_MODEL;
  let response: Response;
  try {
    response = await request.fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(ollamaRequestBody(request.state, request.questions, model)),
      signal: request.signal,
      redirect: "error",
    });
  } catch {
    return { ok: false, reason: "unreachable" };
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return refusal(response.status);
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, reason: "malformed" };
  }
  return parseChatResponse(body, request.questions);
}

export const ollamaBackend: DeciderBackend = { id: "ollama", decide };
