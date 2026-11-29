import assert from "node:assert/strict";
import * as crypto from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import test from "node:test";
import {
  BEDROCK_NOT_WIRED,
  DIRECT_PROVIDERS,
  DirectApiError,
  DirectKeyStore,
  VERTEX_NOT_WIRED,
  anthropicDelta,
  anthropicEndpoint,
  azureEndpoint,
  bedrockEndpoint,
  chatCompletionsBase,
  chatCompletionsDelta,
  chatCompletionsEndpoint,
  directKeySecretName,
  directProviderInfo,
  geminiContents,
  geminiDelta,
  geminiEndpoint,
  geminiStreamEndpoint,
  isRetiredDirectModel,
  listDirectModels,
  maskKey,
  parseChatMode,
  parseDirectProvider,
  probeDirect,
  sendAnthropic,
  sendAzure,
  sendAzureStream,
  sendBedrock,
  sendChatCompletions,
  sendChatCompletionsStream,
  sendDirectMessage,
  sendDirectMessageStream,
  sendGemini,
  signAwsRequest,
  splitSseEvents,
  type ChatCompletionsConfig,
  type DirectChatMessage,
  type DirectProvider,
  type SecretStorageShape,
} from "./directApi";
import { directProviderAdapter, listProviders } from "./providers";

type Handler = (req: IncomingMessage, res: ServerResponse, body: string) => void;

async function startFake(handler: Handler): Promise<{ server: Server; baseUrl: string }> {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => handler(req, res, Buffer.concat(chunks).toString("utf8")));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (typeof address !== "object" || !address) throw new Error("fake server did not bind");
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

test("endpoints use the provider base and trim a trailing slash", () => {
  assert.equal(chatCompletionsEndpoint("groq"), "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(chatCompletionsEndpoint("openai", "https://api.openai.com/v1/"), "https://api.openai.com/v1/chat/completions");
  assert.equal(chatCompletionsEndpoint("deepseek"), "https://api.deepseek.com/v1/chat/completions");
  assert.equal(chatCompletionsEndpoint("xai"), "https://api.x.ai/v1/chat/completions");
  assert.equal(chatCompletionsEndpoint("mistral"), "https://api.mistral.ai/v1/chat/completions");
  assert.equal(chatCompletionsEndpoint("openrouter"), "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(chatCompletionsEndpoint("ollama"), "http://localhost:11434/v1/chat/completions");
  assert.equal(chatCompletionsEndpoint("lmstudio"), "http://localhost:1234/v1/chat/completions");
  assert.equal(chatCompletionsEndpoint("together"), "https://api.together.xyz/v1/chat/completions");
  assert.equal(chatCompletionsEndpoint("fireworks"), "https://api.fireworks.ai/inference/v1/chat/completions");
  assert.equal(chatCompletionsEndpoint("custom", "https://example.invalid/v1"), "https://example.invalid/v1/chat/completions");
  assert.equal(chatCompletionsBase("custom"), "");
  assert.equal(geminiEndpoint("gemini-3.8-flash"), "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent");
  assert.equal(geminiStreamEndpoint("gemini-3.8-flash"), "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse");
  assert.equal(anthropicEndpoint(), "https://api.anthropic.com/v1/messages");
  assert.equal(azureEndpoint("https://my-resource.openai.azure.com/", "my-deployment"), "https://my-resource.openai.azure.com/openai/deployments/my-deployment/chat/completions?api-version=2025-01-01-preview");
  assert.equal(bedrockEndpoint("us-east-1", "anthropic.claude-sonnet-5"), "https://bedrock-runtime.us-east-1.amazonaws.com/model/anthropic.claude-sonnet-5/converse");
});

test("provider table: seventeen providers, Groq first, Copilot needs no key", () => {
  assert.deepEqual(
    DIRECT_PROVIDERS.map((entry) => entry.id),
    ["groq", "gemini", "openai", "anthropic", "deepseek", "xai", "mistral", "openrouter", "ollama", "lmstudio", "custom", "together", "fireworks", "azure", "bedrock", "vertex", "copilot"],
  );
  assert.equal(directProviderInfo("groq").defaultModel, "openai/gpt-oss-120b");
  assert.deepEqual(directProviderInfo("groq").models, ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  assert.equal(directProviderInfo("gemini").defaultModel, "gemini-3.8-flash");
  assert.equal(directProviderInfo("openai").defaultModel, "gpt-6-luna");
  assert.equal(directProviderInfo("anthropic").defaultModel, "claude-sonnet-5");
  assert.equal(directProviderInfo("deepseek").defaultModel, "deepseek-chat");
  assert.equal(directProviderInfo("xai").defaultModel, "grok-4.7");
  assert.equal(directProviderInfo("mistral").defaultModel, "mistral-large-4");
  assert.equal(directProviderInfo("openrouter").defaultModel, "openai/gpt-oss-120b");
  assert.deepEqual(directProviderInfo("openrouter").models, ["openai/gpt-oss-120b", "anthropic/claude-sonnet-5", "qwen/qwen3-coder"]);
  assert.equal(directProviderInfo("ollama").defaultModel, "qwen3:8b");
  assert.equal(directProviderInfo("ollama").needsKey, false);
  assert.equal(directProviderInfo("lmstudio").defaultModel, "openai/gpt-oss-20b");
  assert.equal(directProviderInfo("lmstudio").needsKey, false);
  assert.equal(directProviderInfo("together").defaultModel, "meta-llama/Llama-3.3-70B-Instruct-Turbo");
  assert.equal(directProviderInfo("fireworks").defaultModel, "accounts/fireworks/models/llama-v3p3-70b-instruct");
  // Azure, Bedrock, Vertex AI and custom carry no fixed list: the model is
  // the deployment name, an inference-profile ID, or a free-form ID.
  for (const id of ["custom", "azure", "bedrock", "vertex"] as const) {
    assert.deepEqual(directProviderInfo(id).models, []);
    assert.equal(directProviderInfo(id).defaultModel, "");
  }
  assert.equal(directProviderInfo("copilot").needsKey, false);
  assert.equal(directProviderInfo("copilot").models.length, 0);
  for (const entry of DIRECT_PROVIDERS) {
    assert.ok(entry.models.includes(entry.defaultModel) || entry.models.length === 0);
  }
});

test("provider key pages point at the console that issues the key", () => {
  assert.equal(directProviderInfo("groq").keyUrl, "https://console.groq.com/keys");
  assert.equal(directProviderInfo("gemini").keyUrl, "https://aistudio.google.com/apikey");
  assert.equal(directProviderInfo("openai").keyUrl, "https://platform.openai.com/api-keys");
  assert.equal(directProviderInfo("anthropic").keyUrl, "https://console.anthropic.com/settings/keys");
  assert.equal(directProviderInfo("deepseek").keyUrl, "https://platform.deepseek.com/api_keys");
  assert.equal(directProviderInfo("xai").keyUrl, "https://console.x.ai");
  assert.equal(directProviderInfo("mistral").keyUrl, "https://console.mistral.ai/api-keys");
  assert.equal(directProviderInfo("openrouter").keyUrl, "https://openrouter.ai/keys");
  assert.equal(directProviderInfo("together").keyUrl, "https://api.together.ai/");
  assert.equal(directProviderInfo("fireworks").keyUrl, "https://fireworks.ai/");
  assert.equal(directProviderInfo("azure").keyUrl, "https://portal.azure.com/");
  assert.equal(directProviderInfo("bedrock").keyUrl, "https://aws.amazon.com/bedrock/");
  assert.equal(directProviderInfo("vertex").keyUrl, "https://cloud.google.com/vertex-ai");
  assert.equal(directProviderInfo("ollama").keyUrl, "");
  assert.equal(directProviderInfo("lmstudio").keyUrl, "");
  assert.equal(directProviderInfo("custom").keyUrl, "");
  assert.equal(directProviderInfo("copilot").keyUrl, "");
});

test("an unknown provider id falls back to Groq, the free default", () => {
  assert.equal(directProviderInfo("watson" as DirectProvider).id, "groq");
  assert.equal(parseDirectProvider("watson"), "groq");
  assert.equal(parseDirectProvider("anthropic"), "anthropic");
  assert.equal(parseDirectProvider("xai"), "xai");
  for (const id of ["openrouter", "ollama", "lmstudio", "custom", "together", "fireworks", "azure", "bedrock", "vertex"] as const) {
    assert.equal(parseDirectProvider(id), id);
  }
});

test("provider bases: chat-completions providers carry one, Gemini/Claude/Copilot do not", () => {
  assert.equal(directProviderInfo("groq").baseUrl, "https://api.groq.com/openai/v1");
  assert.equal(directProviderInfo("deepseek").baseUrl, "https://api.deepseek.com/v1");
  assert.equal(directProviderInfo("xai").baseUrl, "https://api.x.ai/v1");
  assert.equal(directProviderInfo("mistral").baseUrl, "https://api.mistral.ai/v1");
  assert.equal(directProviderInfo("openrouter").baseUrl, "https://openrouter.ai/api/v1");
  assert.equal(directProviderInfo("ollama").baseUrl, "http://localhost:11434/v1");
  assert.equal(directProviderInfo("lmstudio").baseUrl, "http://localhost:1234/v1");
  assert.equal(directProviderInfo("together").baseUrl, "https://api.together.xyz/v1");
  assert.equal(directProviderInfo("fireworks").baseUrl, "https://api.fireworks.ai/inference/v1");
  // Custom, Azure, Bedrock and Vertex AI have no fixed base: the endpoint
  // comes from settings (custom/Azure) or the region (Bedrock).
  assert.equal(directProviderInfo("custom").baseUrl, "");
  assert.equal(directProviderInfo("azure").baseUrl, "");
  assert.equal(directProviderInfo("bedrock").baseUrl, "");
  assert.equal(directProviderInfo("vertex").baseUrl, "");
  assert.equal(directProviderInfo("gemini").baseUrl, "");
  assert.equal(directProviderInfo("anthropic").baseUrl, "");
  assert.equal(directProviderInfo("copilot").baseUrl, "");
});

test("retired models are flagged and none of them is listed anywhere", () => {
  for (const retired of ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "gemini-2.0-flash", "gemini-2.0-flash-lite", "gemini-2.5-flash", "claude-sonnet-4-5", "claude-sonnet-4-5-20250929"]) {
    assert.equal(isRetiredDirectModel(retired), true);
    for (const entry of DIRECT_PROVIDERS) assert.ok(!entry.models.includes(retired));
  }
  // gemini-2.5-flash-lite is NOT retired: Google says it is not deprecated
  // and remains available through the API until further notice.
  assert.equal(isRetiredDirectModel("gemini-2.5-flash-lite"), false);
  for (const current of ["openai/gpt-oss-120b", "gemini-3.8-flash", "gpt-6-luna", "claude-sonnet-5", "deepseek-chat", "grok-4.7", "mistral-large-4"]) {
    assert.equal(isRetiredDirectModel(current), false);
  }
});

test("parseDirectProvider and parseChatMode fail closed", () => {
  assert.equal(parseDirectProvider("gemini"), "gemini");
  assert.equal(parseDirectProvider("copilot"), "copilot");
  assert.equal(parseDirectProvider("nope"), "groq");
  assert.equal(parseDirectProvider(undefined), "groq");
  assert.equal(parseChatMode("direct"), "direct");
  assert.equal(parseChatMode("bot"), "bot");
  assert.equal(parseChatMode("nope"), "bot");
});

test("maskKey shows only the last four characters", () => {
  assert.equal(maskKey("gsk_abcdefgh1234"), "••••1234");
  assert.equal(maskKey("abcd"), "••••");
  assert.equal(maskKey("ab"), "••••");
  assert.equal(maskKey(""), "");
});

test("sendChatCompletions posts model and messages with a bearer key", async () => {
  let seen: { url?: string; auth?: string; body?: unknown } = {};
  const { server, baseUrl } = await startFake((req, res, body) => {
    seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(body) };
    json(res, 200, { choices: [{ message: { content: "Hello from Groq." } }] });
  });
  try {
    const config: ChatCompletionsConfig = { provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_test", baseUrl };
    const reply = await sendChatCompletions(config, [{ role: "user", content: "Hi" }]);
    assert.equal(reply, "Hello from Groq.");
    assert.equal(seen.url, "/chat/completions");
    assert.equal(seen.auth, "Bearer gsk_test");
    assert.deepEqual(seen.body, {
      model: "openai/gpt-oss-120b",
      messages: [{ role: "user", content: "Hi" }],
    });
  } finally {
    server.close();
  }
});

test("sendChatCompletions maps 401, 429 and 500", async () => {
  const cases: Array<[number, unknown, string]> = [
    [401, { error: { message: "Invalid API Key" } }, "invalid_key"],
    [429, { error: { message: "Too many requests" } }, "rate_limited"],
    [500, { error: { message: "Server error" } }, "http_error"],
  ];
  for (const [status, body, code] of cases) {
    const { server, baseUrl } = await startFake((_req, res) => json(res, status, body));
    try {
      await assert.rejects(
        sendChatCompletions({ provider: "openai", model: "gpt-6-luna", key: "sk_test", baseUrl }, [{ role: "user", content: "Hi" }]),
        (error: unknown) => error instanceof DirectApiError && error.code === code,
      );
    } finally {
      server.close();
    }
  }
});

test("sendChatCompletions rejects a reply without text", async () => {
  const { server, baseUrl } = await startFake((_req, res) => json(res, 200, { choices: [] }));
  try {
    await assert.rejects(
      sendChatCompletions({ provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_test", baseUrl }, [{ role: "user", content: "Hi" }]),
      (error: unknown) => error instanceof DirectApiError && error.code === "http_error",
    );
  } finally {
    server.close();
  }
});

test("sendGemini posts contents and systemInstruction with the key header", async () => {
  let seen: { url?: string; keyHeader?: string; body?: unknown } = {};
  const { server, baseUrl } = await startFake((req, res, body) => {
    seen = { url: req.url, keyHeader: req.headers["x-goog-api-key"] as string | undefined, body: JSON.parse(body) };
    json(res, 200, { candidates: [{ content: { parts: [{ text: "Hello " }, { text: "from Gemini." }] } }] });
  });
  try {
    const messages: DirectChatMessage[] = [
      { role: "system", content: "Be brief." },
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello!" },
      { role: "user", content: "Again" },
    ];
    const reply = await sendGemini({ provider: "gemini", model: "gemini-3.8-flash", key: "AIza_test", baseUrl }, messages);
    assert.equal(reply, "Hello from Gemini.");
    assert.equal(seen.url, "/models/gemini-3.8-flash:generateContent");
    assert.equal(seen.keyHeader, "AIza_test");
    assert.deepEqual(seen.body, {
      contents: [
        { role: "user", parts: [{ text: "Hi" }] },
        { role: "model", parts: [{ text: "Hello!" }] },
        { role: "user", parts: [{ text: "Again" }] },
      ],
      systemInstruction: { parts: [{ text: "Be brief." }] },
    });
  } finally {
    server.close();
  }
});

test("sendGemini maps an invalid key, rate limit and unknown model", async () => {
  const cases: Array<[number, unknown, string]> = [
    [400, { error: { code: 400, message: "API key not valid.", status: "API_KEY_INVALID" } }, "invalid_key"],
    [429, { error: { code: 429, message: "Quota exceeded.", status: "RESOURCE_EXHAUSTED" } }, "rate_limited"],
    [404, { error: { code: 404, message: "Model not found.", status: "NOT_FOUND" } }, "bad_request"],
  ];
  for (const [status, body, code] of cases) {
    const { server, baseUrl } = await startFake((_req, res) => json(res, status, body));
    try {
      await assert.rejects(
        sendGemini({ provider: "gemini", model: "gemini-3.8-flash", key: "AIza_test", baseUrl }, [{ role: "user", content: "Hi" }]),
        (error: unknown) => error instanceof DirectApiError && error.code === code,
      );
    } finally {
      server.close();
    }
  }
});

test("geminiContents merges same-role neighbours and drops the system prompt", () => {
  const contents = geminiContents([
    { role: "system", content: "System." },
    { role: "user", content: "One" },
    { role: "user", content: "Two" },
    { role: "assistant", content: "Three" },
  ]);
  assert.deepEqual(contents, [
    { role: "user", parts: [{ text: "One" }, { text: "Two" }] },
    { role: "model", parts: [{ text: "Three" }] },
  ]);
});

test("sendDirectMessage routes Gemini and chat completions", async () => {
  const { server, baseUrl } = await startFake((req, res) => {
    if (req.url?.includes(":generateContent")) return json(res, 200, { candidates: [{ content: { parts: [{ text: "Gemini ok." }] } }] });
    return json(res, 200, { choices: [{ message: { content: "Groq ok." } }] });
  });
  try {
    assert.equal(
      await sendDirectMessage({ provider: "gemini", model: "gemini-3.8-flash", key: "AIza_test", baseUrl }, [{ role: "user", content: "Hi" }]),
      "Gemini ok.",
    );
    assert.equal(
      await sendDirectMessage({ provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_test", baseUrl }, [{ role: "user", content: "Hi" }]),
      "Groq ok.",
    );
  } finally {
    server.close();
  }
});

test("sendDirectMessage routes each chat-completions provider to its own base", async () => {
  const seenUrls: string[] = [];
  const { server, baseUrl } = await startFake((req, res) => {
    seenUrls.push(req.url ?? "");
    return json(res, 200, { choices: [{ message: { content: "ok" } }] });
  });
  try {
    for (const [provider, model] of [
      ["deepseek", "deepseek-chat"],
      ["xai", "grok-4.7"],
      ["mistral", "mistral-large-4"],
      ["openai", "gpt-6-luna"],
    ] as const) {
      assert.equal(await sendDirectMessage({ provider, model, key: "k", baseUrl }, [{ role: "user", content: "Hi" }]), "ok");
    }
    // One fake server answers all four, so every call lands on the same
    // chat-completions path — the base URL is what differs in production.
    assert.deepEqual(seenUrls, ["/chat/completions", "/chat/completions", "/chat/completions", "/chat/completions"]);
  } finally {
    server.close();
  }
});

test("probeDirect: a reply means ok, a 401 means a bad key, a dead server means unreachable", async () => {
  const { server, baseUrl } = await startFake((_req, res) => json(res, 200, { choices: [{ message: { content: "OK" } }] }));
  try {
    assert.deepEqual(await probeDirect({ provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_test", baseUrl }), { ok: true });
  } finally {
    server.close();
  }
  const bad = await startFake((_req, res) => json(res, 401, { error: { message: "Invalid API Key" } }));
  try {
    const result = await probeDirect({ provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_bad", baseUrl: bad.baseUrl });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "invalid_key");
  } finally {
    bad.server.close();
  }
  const dead = await startFake((_req, res) => json(res, 200, {}));
  const port = (dead.server.address() as { port: number }).port;
  dead.server.close();
  const unreachable = await probeDirect({ provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_test", baseUrl: `http://127.0.0.1:${port}` });
  assert.equal(unreachable.ok, false);
  if (!unreachable.ok) assert.equal(unreachable.code, "unreachable");
});

function fakeSecrets(): { store: SecretStorageShape; seen: Map<string, string> } {
  const seen = new Map<string, string>();
  const store: SecretStorageShape = {
    get: async (key) => seen.get(key),
    store: async (key, value) => {
      seen.set(key, value);
    },
    delete: async (key) => {
      seen.delete(key);
    },
  };
  return { store, seen };
}

test("DirectKeyStore keeps one secret per provider and clears it", async () => {
  const { store, seen } = fakeSecrets();
  const keys = new DirectKeyStore(store);
  assert.equal(await keys.get("groq"), undefined);
  await keys.set("groq", "gsk_abc");
  await keys.set("openai", "sk_xyz");
  assert.equal(await keys.get("groq"), "gsk_abc");
  assert.equal(await keys.get("openai"), "sk_xyz");
  assert.equal(seen.get(directKeySecretName("groq")), "gsk_abc");
  assert.equal(directKeySecretName("gemini"), "sanremes.directKey.gemini");
  await keys.delete("groq");
  assert.equal(await keys.get("groq"), undefined);
  assert.equal(await keys.get("openai"), "sk_xyz");
});

test("sendAnthropic posts the Messages API shape with x-api-key and anthropic-version", async () => {
  let seen: { url?: string; apiKey?: string; version?: string; body?: unknown } = {};
  const { server, baseUrl } = await startFake((req, res, body) => {
    seen = { url: req.url, apiKey: req.headers["x-api-key"] as string | undefined, version: req.headers["anthropic-version"] as string | undefined, body: JSON.parse(body) };
    json(res, 200, { content: [{ type: "text", text: "Hello " }, { type: "text", text: "from Claude." }] });
  });
  try {
    const reply = await sendAnthropic(
      { provider: "anthropic", model: "claude-sonnet-5", key: "sk-ant-test", baseUrl },
      [
        { role: "system", content: "Be brief." },
        { role: "user", content: "Hi" },
      ],
    );
    assert.equal(reply, "Hello from Claude.");
    assert.equal(seen.url, "/messages");
    assert.equal(seen.apiKey, "sk-ant-test");
    assert.equal(seen.version, "2023-06-01");
    assert.deepEqual(seen.body, {
      model: "claude-sonnet-5",
      max_tokens: 8192,
      system: "Be brief.",
      messages: [{ role: "user", content: "Hi" }],
    });
  } finally {
    server.close();
  }
});

test("sendAnthropic assembles text blocks and skips non-text blocks", async () => {
  const { server, baseUrl } = await startFake((_req, res) =>
    json(res, 200, { content: [{ type: "thinking", thinking: "hmm" }, { type: "text", text: "First." }, { type: "text", text: " Second." }] }),
  );
  try {
    assert.equal(
      await sendAnthropic({ provider: "anthropic", model: "claude-sonnet-5", key: "sk-ant-test", baseUrl }, [{ role: "user", content: "Hi" }]),
      "First. Second.",
    );
  } finally {
    server.close();
  }
});

test("sendAnthropic maps 401, 429 and an overloaded error", async () => {
  const cases: Array<[number, unknown, string]> = [
    [401, { error: { type: "authentication_error", message: "invalid x-api-key" } }, "invalid_key"],
    [429, { error: { type: "rate_limit_error", message: "Too many requests" } }, "rate_limited"],
    [529, { error: { type: "overloaded_error", message: "Overloaded" } }, "http_error"],
  ];
  for (const [status, body, code] of cases) {
    const { server, baseUrl } = await startFake((_req, res) => json(res, status, body));
    try {
      await assert.rejects(
        sendAnthropic({ provider: "anthropic", model: "claude-sonnet-5", key: "sk-ant-test", baseUrl }, [{ role: "user", content: "Hi" }]),
        (error: unknown) => error instanceof DirectApiError && error.code === code,
      );
    } finally {
      server.close();
    }
  }
});

test("sendDirectMessage routes Claude through the Messages API", async () => {
  const { server, baseUrl } = await startFake((req, res) => {
    if (req.url?.endsWith("/messages")) return json(res, 200, { content: [{ type: "text", text: "Claude ok." }] });
    return json(res, 200, { choices: [{ message: { content: "Other ok." } }] });
  });
  try {
    assert.equal(
      await sendDirectMessage({ provider: "anthropic", model: "claude-sonnet-5", key: "sk-ant-test", baseUrl }, [{ role: "user", content: "Hi" }]),
      "Claude ok.",
    );
  } finally {
    server.close();
  }
});

test("splitSseEvents buffers a partial event across chunks", () => {
  const first = splitSseEvents('data: {"a":1}\n\ndata: {"b":2');
  assert.deepEqual(first.events, ['data: {"a":1}']);
  assert.equal(first.rest, 'data: {"b":2');
  const second = splitSseEvents(`${first.rest}}\n\n`);
  assert.deepEqual(second.events, ['data: {"b":2}']);
  assert.equal(second.rest, "");
  const crlf = splitSseEvents("data: x\r\n\r\ndata: y\r\n\r\n");
  assert.deepEqual(crlf.events, ["data: x", "data: y"]);
});

test("chatCompletionsDelta reads delta content, honours [DONE] and skips junk", () => {
  assert.deepEqual(chatCompletionsDelta('data: {"choices":[{"delta":{"content":"Hello "}}]}'), { done: false, text: "Hello " });
  assert.deepEqual(chatCompletionsDelta("data: [DONE]"), { done: true, text: "" });
  assert.deepEqual(chatCompletionsDelta(": heartbeat\n\ndata: not json"), { done: false, text: "" });
  assert.deepEqual(chatCompletionsDelta('data: {"choices":[{"delta":{}}]}'), { done: false, text: "" });
});

test("geminiDelta joins candidate text parts", () => {
  assert.deepEqual(geminiDelta('data: {"candidates":[{"content":{"parts":[{"text":"Hello "},{"text":"Gemini."}]}}]}'), { done: false, text: "Hello Gemini." });
  assert.deepEqual(geminiDelta('data: {"candidates":[]}'), { done: false, text: "" });
});

test("anthropicDelta takes text_delta only and ignores other events", () => {
  assert.deepEqual(
    anthropicDelta('event: content_block_delta\ndata: {"delta":{"type":"text_delta","text":"Hello "}}'),
    { done: false, text: "Hello " },
  );
  assert.deepEqual(anthropicDelta('event: message_start\ndata: {"type":"message_start"}'), { done: false, text: "" });
  assert.deepEqual(anthropicDelta('event: ping\ndata: {}'), { done: false, text: "" });
  assert.deepEqual(
    anthropicDelta('event: content_block_delta\ndata: {"delta":{"type":"input_json_delta","partial_json":"{}"}}'),
    { done: false, text: "" },
  );
});

function sse(res: ServerResponse, chunks: string[], delaysMs = 5): void {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  void (async () => {
    for (const chunk of chunks) {
      res.write(chunk);
      await new Promise((resolve) => setTimeout(resolve, delaysMs));
    }
    res.end();
  })();
}

test("sendChatCompletionsStream delivers tokens in order across split chunks", async () => {
  const { server, baseUrl } = await startFake((_req, res) =>
    sse(res, [
      'data: {"choices":[{"delta":{"content":"Hel',
      'lo "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"world."}}]}\n\n',
      "data: [DONE]\n\n",
    ]),
  );
  try {
    const tokens: string[] = [];
    const reply = await sendChatCompletionsStream(
      { provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_test", baseUrl },
      [{ role: "user", content: "Hi" }],
      (token) => tokens.push(token),
    );
    assert.equal(reply, "Hello world.");
    assert.deepEqual(tokens, ["Hello ", "world."]);
  } finally {
    server.close();
  }
});

test("sendDirectMessageStream routes chat completions, Gemini and Claude streams", async () => {
  const { server, baseUrl } = await startFake((req, res) => {
    if (req.url?.includes(":streamGenerateContent")) {
      return sse(res, ['data: {"candidates":[{"content":{"parts":[{"text":"Gemini "}]}}]}\n\n', 'data: {"candidates":[{"content":{"parts":[{"text":"stream."}]}}]}\n\n']);
    }
    if (req.url?.endsWith("/messages")) {
      return sse(res, [
        'event: content_block_delta\ndata: {"delta":{"type":"text_delta","text":"Claude "}}\n\n',
        'event: content_block_delta\ndata: {"delta":{"type":"text_delta","text":"stream."}}\n\n',
        'event: message_stop\ndata: {}\n\n',
      ]);
    }
    return sse(res, ['data: {"choices":[{"delta":{"content":"Groq stream."}}]}\n\n', "data: [DONE]\n\n"]);
  });
  try {
    const seen: string[] = [];
    assert.equal(
      await sendDirectMessageStream({ provider: "gemini", model: "gemini-3.8-flash", key: "AIza_test", baseUrl }, [{ role: "user", content: "Hi" }], (token) => seen.push(token)),
      "Gemini stream.",
    );
    assert.deepEqual(seen, ["Gemini ", "stream."]);
    seen.length = 0;
    assert.equal(
      await sendDirectMessageStream({ provider: "anthropic", model: "claude-sonnet-5", key: "sk-ant-test", baseUrl }, [{ role: "user", content: "Hi" }], (token) => seen.push(token)),
      "Claude stream.",
    );
    assert.deepEqual(seen, ["Claude ", "stream."]);
    assert.equal(
      await sendDirectMessageStream({ provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_test", baseUrl }, [{ role: "user", content: "Hi" }], () => {}),
      "Groq stream.",
    );
  } finally {
    server.close();
  }
});

test("streaming maps a mid-stream 401 to invalid_key", async () => {
  const { server, baseUrl } = await startFake((_req, res) => json(res, 401, { error: { message: "Invalid API Key" } }));
  try {
    await assert.rejects(
      sendChatCompletionsStream({ provider: "openai", model: "gpt-6-luna", key: "sk_test", baseUrl }, [{ role: "user", content: "Hi" }], () => {}),
      (error: unknown) => error instanceof DirectApiError && error.code === "invalid_key",
    );
  } finally {
    server.close();
  }
});

test("sendAzure posts the deployment path with the api-key header", async () => {
  let seen: { url?: string; apiKey?: string; auth?: string; body?: unknown } = {};
  const { server, baseUrl } = await startFake((req, res, body) => {
    seen = { url: req.url, apiKey: req.headers["api-key"] as string | undefined, auth: req.headers.authorization, body: JSON.parse(body) };
    json(res, 200, { choices: [{ message: { content: "Hello from Azure." } }] });
  });
  try {
    const reply = await sendAzure({ provider: "azure", model: "my-deployment", key: "az_test", baseUrl }, [{ role: "user", content: "Hi" }]);
    assert.equal(reply, "Hello from Azure.");
    assert.equal(seen.url, "/openai/deployments/my-deployment/chat/completions?api-version=2025-01-01-preview");
    assert.equal(seen.apiKey, "az_test");
    assert.equal(seen.auth, undefined);
    assert.deepEqual(seen.body, { messages: [{ role: "user", content: "Hi" }] });
  } finally {
    server.close();
  }
});

test("sendAzureStream streams and maps a missing deployment to bad_request", async () => {
  const { server, baseUrl } = await startFake((_req, res) => sse(res, ['data: {"choices":[{"delta":{"content":"Azure stream."}}]}\n\n', "data: [DONE]\n\n"]));
  try {
    const tokens: string[] = [];
    assert.equal(
      await sendAzureStream({ provider: "azure", model: "my-deployment", key: "az_test", baseUrl }, [{ role: "user", content: "Hi" }], (token) => tokens.push(token)),
      "Azure stream.",
    );
    assert.deepEqual(tokens, ["Azure stream."]);
  } finally {
    server.close();
  }
  const missing = await startFake((_req, res) => json(res, 404, { error: { message: "Deployment not found" } }));
  try {
    await assert.rejects(
      sendAzure({ provider: "azure", model: "nope", key: "az_test", baseUrl: missing.baseUrl }, [{ role: "user", content: "Hi" }]),
      (error: unknown) => error instanceof DirectApiError && error.code === "bad_request",
    );
  } finally {
    missing.server.close();
  }
});

test("sendAzure without an endpoint fails plainly", async () => {
  await assert.rejects(
    sendAzure({ provider: "azure", model: "my-deployment", key: "az_test" }, [{ role: "user", content: "Hi" }]),
    (error: unknown) => error instanceof DirectApiError && error.code === "bad_request" && /endpoint/i.test(error.message),
  );
});

test("Ollama probe works with no key and sends no Authorization header", async () => {
  let auth: string | undefined = "unset";
  const { server, baseUrl } = await startFake((req, res) => {
    auth = req.headers.authorization;
    json(res, 200, { choices: [{ message: { content: "OK" } }] });
  });
  try {
    assert.deepEqual(await probeDirect({ provider: "ollama", model: "qwen3:8b", key: "", baseUrl }), { ok: true });
    assert.equal(auth, undefined);
    const reply = await sendChatCompletions({ provider: "ollama", model: "qwen3:8b", key: "", baseUrl }, [{ role: "user", content: "Hi" }]);
    assert.equal(reply, "OK");
    assert.equal(auth, undefined);
  } finally {
    server.close();
  }
});

test("LM Studio probe works with no key", async () => {
  const { server, baseUrl } = await startFake((_req, res) => json(res, 200, { choices: [{ message: { content: "OK" } }] }));
  try {
    assert.deepEqual(await probeDirect({ provider: "lmstudio", model: "openai/gpt-oss-20b", key: "", baseUrl }), { ok: true });
  } finally {
    server.close();
  }
});

test("custom provider without an endpoint fails plainly, and no key value ever appears in an error message", async () => {
  const key = "sk-TESTKEY-abcdef";
  await assert.rejects(
    sendDirectMessage({ provider: "custom", model: "my-model", key }, [{ role: "user", content: "Hi" }]),
    (error: unknown) => error instanceof DirectApiError && error.code === "bad_request" && !error.message.includes(key),
  );
  const { server, baseUrl } = await startFake((_req, res) => json(res, 400, { error: { message: "Bad model name" } }));
  try {
    await assert.rejects(
      sendDirectMessage({ provider: "groq", model: "openai/gpt-oss-120b", key, baseUrl }, [{ role: "user", content: "Hi" }]),
      (error: unknown) => error instanceof Error && !error.message.includes(key) && !error.message.includes("TESTKEY"),
    );
    await assert.rejects(
      sendChatCompletionsStream({ provider: "groq", model: "openai/gpt-oss-120b", key, baseUrl }, [{ role: "user", content: "Hi" }], () => {}),
      (error: unknown) => error instanceof Error && !error.message.includes(key),
    );
    const result = await probeDirect({ provider: "groq", model: "openai/gpt-oss-120b", key, baseUrl });
    assert.equal(result.ok, false);
    if (!result.ok) assert.ok(!result.message.includes(key));
  } finally {
    server.close();
  }
});

test("sendDirectMessage routes every new chat-completions provider", async () => {
  const seenUrls: string[] = [];
  const { server, baseUrl } = await startFake((req, res) => {
    seenUrls.push(req.url ?? "");
    return json(res, 200, { choices: [{ message: { content: "ok" } }] });
  });
  try {
    for (const [provider, model] of [
      ["openrouter", "openai/gpt-oss-120b"],
      ["ollama", "qwen3:8b"],
      ["lmstudio", "openai/gpt-oss-20b"],
      ["together", "meta-llama/Llama-3.3-70B-Instruct-Turbo"],
      ["fireworks", "accounts/fireworks/models/llama-v3p3-70b-instruct"],
      ["custom", "my-model"],
    ] as const) {
      assert.equal(await sendDirectMessage({ provider, model, key: provider === "ollama" || provider === "lmstudio" ? "" : "k", baseUrl }, [{ role: "user", content: "Hi" }]), "ok");
    }
    assert.deepEqual(seenUrls, ["/chat/completions", "/chat/completions", "/chat/completions", "/chat/completions", "/chat/completions", "/chat/completions"]);
  } finally {
    server.close();
  }
});

test("listDirectModels reads /models live and falls back to the curated list", async () => {
  const { server, baseUrl } = await startFake((req, res) => {
    if (req.url === "/models") return json(res, 200, { data: [{ id: "qwen3:8b" }, { id: "llama3.1:8b" }] });
    return json(res, 200, { choices: [{ message: { content: "ok" } }] });
  });
  try {
    assert.deepEqual(await listDirectModels({ provider: "ollama", model: "qwen3:8b", key: "", baseUrl }), ["qwen3:8b", "llama3.1:8b"]);
  } finally {
    server.close();
  }
  const down = await startFake((_req, res) => json(res, 500, { error: { message: "boom" } }));
  try {
    assert.deepEqual(await listDirectModels({ provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_test", baseUrl: down.baseUrl }), ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  } finally {
    down.server.close();
  }
});

test("listDirectModels covers Gemini, Azure deployments, and the not-wired providers", async () => {
  const { server, baseUrl } = await startFake((req, res) => {
    if (req.url === "/models") return json(res, 200, { models: [{ name: "models/gemini-3.8-flash" }, { name: "models/gemini-4-neon" }] });
    if (req.url?.startsWith("/openai/deployments")) return json(res, 200, { data: [{ id: "my-deployment" }] });
    return json(res, 404, {});
  });
  try {
    assert.deepEqual(await listDirectModels({ provider: "gemini", model: "gemini-3.8-flash", key: "AIza_test", baseUrl }), ["gemini-3.8-flash", "gemini-4-neon"]);
    assert.deepEqual(await listDirectModels({ provider: "azure", model: "my-deployment", key: "az_test", baseUrl }), ["my-deployment"]);
  } finally {
    server.close();
  }
  assert.deepEqual(await listDirectModels({ provider: "bedrock", model: "", key: "" }), []);
  assert.deepEqual(await listDirectModels({ provider: "vertex", model: "", key: "" }), []);
  assert.deepEqual(await listDirectModels({ provider: "anthropic", model: "claude-sonnet-5", key: "sk-ant-test" }), ["claude-sonnet-5", "claude-opus-4-8"]);
  assert.deepEqual(await listDirectModels({ provider: "azure", model: "", key: "" }), []);
});

test("signAwsRequest matches an independently computed SigV4 signature", () => {
  const body = JSON.stringify({ messages: [{ role: "user", content: [{ text: "Hi" }] }] });
  const payloadHash = crypto.createHash("sha256").update(body, "utf8").digest("hex");
  const signed = signAwsRequest({
    method: "POST",
    url: "https://bedrock-runtime.us-east-1.amazonaws.com/model/anthropic.claude-sonnet-5/converse",
    body,
    region: "us-east-1",
    service: "bedrock",
    accessKeyId: "AKIDEXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
    now: new Date("2026-11-29T12:00:00.000Z"),
  });
  assert.equal(signed["x-amz-date"], "20261129T120000Z");
  assert.equal(signed["x-amz-content-sha256"], payloadHash);
  const canonicalRequest = [
    "POST",
    "/model/anthropic.claude-sonnet-5/converse",
    "",
    "host:bedrock-runtime.us-east-1.amazonaws.com\n" + `x-amz-content-sha256:${payloadHash}\n` + "x-amz-date:20261129T120000Z\n",
    "host;x-amz-content-sha256;x-amz-date",
    payloadHash,
  ].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256", "20261129T120000Z", "20261129/us-east-1/bedrock/aws4_request", crypto.createHash("sha256").update(canonicalRequest, "utf8").digest("hex")].join("\n");
  const hmac = (key: Buffer | string, data: string): Buffer => crypto.createHmac("sha256", key).update(data, "utf8").digest();
  const signingKey = hmac(hmac(hmac(hmac("AWS4wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY", "20261129"), "us-east-1"), "bedrock"), "aws4_request");
  const expected = crypto.createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");
  assert.equal(
    signed.Authorization,
    `AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20261129/us-east-1/bedrock/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=${expected}`,
  );
  const again = signAwsRequest({
    method: "POST",
    url: "https://bedrock-runtime.us-east-1.amazonaws.com/model/anthropic.claude-sonnet-5/converse",
    body,
    region: "us-east-1",
    service: "bedrock",
    accessKeyId: "AKIDEXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
    now: new Date("2026-11-29T12:00:00.000Z"),
  });
  assert.equal(again.Authorization, signed.Authorization);
});

test("sendBedrock posts the Converse shape with a SigV4 Authorization header", async () => {
  let seen: { url?: string; auth?: string; date?: string; body?: unknown } = {};
  const { server, baseUrl } = await startFake((req, res, body) => {
    seen = { url: req.url, auth: req.headers.authorization, date: req.headers["x-amz-date"] as string | undefined, body: JSON.parse(body) };
    json(res, 200, { output: { message: { content: [{ text: "Hello " }, { text: "from Bedrock." }] } } });
  });
  try {
    const reply = await sendBedrock(
      { region: "us-east-1", accessKeyId: "AKIDEXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY", model: "anthropic.claude-sonnet-5", baseUrl },
      [
        { role: "system", content: "Be brief." },
        { role: "user", content: "Hi" },
      ],
    );
    assert.equal(reply, "Hello from Bedrock.");
    assert.equal(seen.url, "/model/anthropic.claude-sonnet-5/converse");
    assert.match(seen.auth ?? "", /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/us-east-1\/bedrock\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
    assert.match(seen.date ?? "", /^\d{8}T\d{6}Z$/);
    assert.deepEqual(seen.body, {
      messages: [{ role: "user", content: [{ text: "Hi" }] }],
      inferenceConfig: { maxTokens: 8192 },
      system: [{ text: "Be brief." }],
    });
  } finally {
    server.close();
  }
});

test("sendBedrock maps a 403 to invalid_key without leaking credentials", async () => {
  const { server, baseUrl } = await startFake((_req, res) => json(res, 403, { message: "Not authorized" }));
  try {
    await assert.rejects(
      sendBedrock({ region: "us-east-1", accessKeyId: "AKIDEXAMPLE", secretAccessKey: "SECRETEXAMPLE", model: "anthropic.claude-sonnet-5", baseUrl }, [{ role: "user", content: "Hi" }]),
      (error: unknown) => error instanceof DirectApiError && error.code === "invalid_key" && !error.message.includes("SECRETEXAMPLE"),
    );
  } finally {
    server.close();
  }
});

test("Bedrock and Vertex AI fail plainly as not wired, never as a key error", async () => {
  await assert.rejects(
    sendDirectMessage({ provider: "bedrock", model: "anthropic.claude-sonnet-5", key: "AKIDEXAMPLE" }, [{ role: "user", content: "Hi" }]),
    (error: unknown) => error instanceof DirectApiError && /not wired/i.test(error.message) && error.message === BEDROCK_NOT_WIRED,
  );
  await assert.rejects(
    sendDirectMessage({ provider: "vertex", model: "gemini-3.8-flash", key: "k" }, [{ role: "user", content: "Hi" }]),
    (error: unknown) => error instanceof DirectApiError && /not wired/i.test(error.message) && error.message === VERTEX_NOT_WIRED,
  );
  await assert.rejects(
    sendDirectMessageStream({ provider: "bedrock", model: "anthropic.claude-sonnet-5", key: "AKIDEXAMPLE" }, [{ role: "user", content: "Hi" }], () => {}),
    (error: unknown) => error instanceof DirectApiError && /not wired/i.test(error.message),
  );
  const probe = await probeDirect({ provider: "bedrock", model: "anthropic.claude-sonnet-5", key: "AKIDEXAMPLE" });
  assert.equal(probe.ok, false);
  if (!probe.ok) assert.match(probe.message, /not wired/i);
});

test("Provider adapter: send/list/stream/testConnection route through the table", async () => {
  const { server, baseUrl } = await startFake((req, res) => {
    if (req.url === "/models") return json(res, 200, { data: [{ id: "openai/gpt-oss-120b" }] });
    return json(res, 200, { choices: [{ message: { content: "ok" } }] });
  });
  try {
    const groq = directProviderAdapter("groq");
    assert.equal(groq.label, "Groq");
    assert.equal(groq.needsKey, true);
    assert.equal(await groq.sendMessage({ provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_test", baseUrl }, [{ role: "user", content: "Hi" }]), "ok");
    assert.deepEqual(await groq.listModels({ provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_test", baseUrl }), ["openai/gpt-oss-120b"]);
    assert.equal(typeof groq.stream, "function");
    assert.deepEqual(await groq.testConnection({ provider: "groq", model: "openai/gpt-oss-120b", key: "gsk_test", baseUrl }), { ok: true });
    const bedrock = directProviderAdapter("bedrock");
    assert.equal(bedrock.stream, undefined);
    const ollama = directProviderAdapter("ollama");
    assert.equal(ollama.needsKey, false);
    assert.equal(typeof ollama.stream, "function");
  } finally {
    server.close();
  }
});

test("listProviders returns the sixteen Direct providers in table order", () => {
  const providers = listProviders();
  assert.equal(providers.length, 16);
  assert.deepEqual(
    providers.map((provider) => provider.id),
    ["groq", "gemini", "openai", "anthropic", "deepseek", "xai", "mistral", "openrouter", "ollama", "lmstudio", "custom", "together", "fireworks", "azure", "bedrock", "vertex"],
  );
  for (const provider of providers) assert.equal(provider.label, directProviderInfo(provider.id).label);
});
