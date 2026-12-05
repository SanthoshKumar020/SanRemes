import { describe, expect, it, vi } from "vitest";

import type { AppConfig } from "../config.ts";
import { createDecider, deciderAccounts, deciderSavePatch, describeDecider } from "./index.ts";
import { ollamaAccount } from "./accounts.ts";
import { OLLAMA_DECIDER_BASE_URL, OLLAMA_DECIDER_MODEL, ollamaBackend, ollamaEndpoint } from "./ollama.ts";
import type { BackendRequest, DeciderQuestion } from "./types.ts";

const CHOICE: Record<string, DeciderQuestion> = {
  answer: { type: "choice", instructions: "Is this a short chat line or work?", options: { simple: "a short chat line", complex: "work" } },
};
const YESNO: Record<string, DeciderQuestion> = {
  answer: { type: "yesno", instructions: "Is the sky blue?" },
};
const SCORE: Record<string, DeciderQuestion> = {
  answer: { type: "score", instructions: "How confident?", levels: ["low", "high"] },
};

function chatBody(content: unknown, model = "qwen3:4b"): unknown {
  return { model, choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }], usage: { prompt_tokens: 42 } };
}

function answersBody(answer: unknown): unknown {
  return { answers: { answer } };
}

function request(overrides: Partial<BackendRequest> = {}): BackendRequest {
  return {
    key: "",
    state: { text: "hi" },
    questions: CHOICE,
    signal: new AbortController().signal,
    fetch: vi.fn() as unknown as typeof fetch,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("ollamaEndpoint", () => {
  it("defaults to this machine's Ollama", () => {
    expect(ollamaEndpoint(undefined)?.toString()).toBe(`${OLLAMA_DECIDER_BASE_URL}/chat/completions`);
    expect(ollamaEndpoint("")?.toString()).toBe(`${OLLAMA_DECIDER_BASE_URL}/chat/completions`);
  });

  it("accepts an origin with or without /v1, and https anywhere", () => {
    expect(ollamaEndpoint("http://127.0.0.1:11434")?.toString()).toBe("http://127.0.0.1:11434/v1/chat/completions");
    expect(ollamaEndpoint("http://127.0.0.1:11434/v1")?.toString()).toBe("http://127.0.0.1:11434/v1/chat/completions");
    expect(ollamaEndpoint("https://ollama.example.com")?.toString()).toBe("https://ollama.example.com/v1/chat/completions");
  });

  it("refuses plain http anywhere but this machine", () => {
    expect(ollamaEndpoint("http://example.com")).toBeNull();
  });
});

describe("ollamaBackend", () => {
  it("posts plain JSON objects to the local chat endpoint, with no key", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(chatBody(answersBody({
      type: "choice", choice: "simple", probabilities: { simple: 0.9, complex: 0.1 },
    }))));
    const result = await ollamaBackend.decide(request({ fetch: fetchImpl as unknown as typeof fetch, model: "qwen3:4b" }));
    expect(result).toMatchObject({ ok: true, answers: { answer: { type: "choice", choice: "simple", pTop: 0.9 } }, model: "qwen3:4b", inputTokens: 42 });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe(`${OLLAMA_DECIDER_BASE_URL}/chat/completions`);
    expect(init!.method).toBe("POST");
    expect(init!.headers).not.toHaveProperty("authorization");
    const body = JSON.parse(String(init!.body));
    expect(body.model).toBe("qwen3:4b");
    expect(body.temperature).toBe(0);
    expect(body.response_format).toEqual({ type: "json_object" });
  });

  it("uses the saved base URL and the default model when none is named", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(chatBody(answersBody({ type: "noul", noul: 0.8 }))));
    const result = await ollamaBackend.decide(request({
      fetch: fetchImpl as unknown as typeof fetch, baseUrl: "http://localhost:11434", questions: YESNO,
    }));
    expect(result.ok).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe("http://localhost:11434/v1/chat/completions");
    expect(JSON.parse(String(init!.body)).model).toBe(OLLAMA_DECIDER_MODEL);
  });

  it("reads yes/no and score answers the same way", async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(chatBody(answersBody({ type: "noul", noul: 0.8 }))))
      .mockResolvedValueOnce(jsonResponse(chatBody(answersBody({ type: "score", score: 1, probabilities: { "0": 0.2, "1": 0.8 } }))));
    expect(await ollamaBackend.decide(request({ fetch: fetchImpl as unknown as typeof fetch, questions: YESNO })))
      .toMatchObject({ ok: true, answers: { answer: { type: "yesno", p: 0.8 } } });
    expect(await ollamaBackend.decide(request({ fetch: fetchImpl as unknown as typeof fetch, questions: SCORE })))
      .toMatchObject({ ok: true, answers: { answer: { type: "score", level: 1 } } });
  });

  it("a fetch failure is unreachable, a refusal is the status, and unreadable answers are malformed", async () => {
    const failing = vi.fn<typeof fetch>().mockRejectedValue(new Error("down"));
    expect(await ollamaBackend.decide(request({ fetch: failing as unknown as typeof fetch }))).toEqual({ ok: false, reason: "unreachable" });
    const refused = vi.fn<typeof fetch>().mockResolvedValue(new Response("", { status: 404 }));
    expect(await ollamaBackend.decide(request({ fetch: refused as unknown as typeof fetch }))).toEqual({ ok: false, reason: "http_error", status: 404 });
    const malformed = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(chatBody("not json {")));
    expect(await ollamaBackend.decide(request({ fetch: malformed as unknown as typeof fetch }))).toEqual({ ok: false, reason: "malformed" });
    const wrongShape = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(chatBody(answersBody({ type: "choice", choice: "other", probabilities: { simple: 0.5, complex: 0.5 } }))));
    expect(await ollamaBackend.decide(request({ fetch: wrongShape as unknown as typeof fetch }))).toEqual({ ok: false, reason: "malformed" });
  });

  it("a question outside the limits is misconfigured before any call", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const oneOption: Record<string, DeciderQuestion> = {
      answer: { type: "choice", instructions: "Pick one.", options: { only: "the only option" } },
    };
    expect(await ollamaBackend.decide(request({ fetch: fetchImpl as unknown as typeof fetch, questions: oneOption })))
      .toEqual({ ok: false, reason: "misconfigured" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("ollamaAccount", () => {
  const cfg = (decider: AppConfig["decider"]): AppConfig => ({ decider });

  it("needs a named model, and refuses a non-loopback http address", () => {
    expect(ollamaAccount(cfg({ provider: "ollama" }))).toBeNull();
    expect(ollamaAccount(cfg({ provider: "ollama", localModel: "  " }))).toBeNull();
    expect(ollamaAccount(cfg({ provider: "ollama", localModel: "qwen3:4b", localBaseUrl: "http://example.com" }))).toBeNull();
  });

  it("is a keyless account at the saved address, or the default", () => {
    expect(ollamaAccount(cfg({ provider: "ollama", localModel: "qwen3:4b" })))
      .toEqual({ provider: "ollama", token: "", api: OLLAMA_DECIDER_BASE_URL, included: false });
    expect(ollamaAccount(cfg({ provider: "ollama", localModel: "qwen3:4b", localBaseUrl: "http://localhost:11434/v1" })))
      .toEqual({ provider: "ollama", token: "", api: "http://localhost:11434/v1", included: false });
  });
});

describe("advisor wiring", () => {
  const cfg = (decider: AppConfig["decider"]): AppConfig => ({ decider });

  it("a chosen local model decides alone; without a model nothing does", () => {
    expect(deciderAccounts(cfg({ provider: "ollama", localModel: "qwen3:4b" })).map((account) => account.provider)).toEqual(["ollama"]);
    expect(deciderAccounts(cfg({ provider: "ollama" }))).toEqual([]);
    expect(describeDecider(cfg({ provider: "ollama", localModel: "qwen3:4b", enabled: true }))).toMatchObject({
      provider: "ollama", model: "qwen3:4b", baseUrl: OLLAMA_DECIDER_BASE_URL, configured: true, enabled: true,
    });
  });

  it("saving a local model switches the decider on; clearing it switches it off", () => {
    expect(deciderSavePatch({ localModel: "qwen3:4b" }, {})).toMatchObject({ ok: true, patch: { enabled: true } });
    expect(deciderSavePatch({ localModel: "qwen3:4b" }, {}).ok).toBe(true);
    expect(deciderSavePatch({ localModel: "" }, { provider: "ollama", localModel: "qwen3:4b", enabled: true }))
      .toMatchObject({ ok: true, patch: { enabled: false } });
    expect(deciderSavePatch({ localBaseUrl: "http://example.com" }, {})).toMatchObject({ ok: false, errorKey: "serverError.decider.localBaseUrlRequired" });
    expect(deciderSavePatch({ provider: "ollama", enabled: true }, {})).toMatchObject({ ok: false, errorKey: "serverError.decider.localModelRequired" });
  });

  it("the key check and the turn classifier run on the local model", async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(chatBody(answersBody({ type: "noul", noul: 0.95 }))))
      .mockResolvedValueOnce(jsonResponse(chatBody(answersBody({
        type: "choice", choice: "simple", probabilities: { simple: 0.92, complex: 0.08 },
      }))));
    const decider = createDecider({ config: () => cfg({ provider: "ollama", localModel: "qwen3:4b", enabled: true }), fetch: fetchImpl as unknown as typeof fetch });
    expect(await decider.testKey()).toMatchObject({ ok: true, provider: "ollama" });
    const routed = await decider.choose("turnRoute", { text: "thanks!" }, {
      instructions: "Is this request a short chat line or work that needs a strong model?",
      options: { simple: "a short chat line", complex: "work" },
    });
    expect(routed).toMatchObject({ ok: true, provider: "ollama", answers: { choice: "simple", pTop: 0.92 } });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls.every(([url]) => String(url).startsWith("http://127.0.0.1:11434"))).toBe(true);
  });

  it("an unreachable local server falls back to no answer, never a throw", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockRejectedValue(new Error("down"));
    const decider = createDecider({ config: () => cfg({ provider: "ollama", localModel: "qwen3:4b", enabled: true }), fetch: fetchImpl as unknown as typeof fetch });
    await expect(decider.choose("turnRoute", { text: "hi" }, {
      instructions: "Is this request a short chat line or work?",
      options: { simple: "a short chat line", complex: "work" },
    })).resolves.toEqual({ ok: false, provider: "ollama", reason: "unreachable", latencyMs: expect.any(Number) });
  });
});
