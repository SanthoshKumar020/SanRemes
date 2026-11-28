import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import test from "node:test";
import {
  DIRECT_PROVIDERS,
  DirectApiError,
  DirectKeyStore,
  chatCompletionsEndpoint,
  directKeySecretName,
  directProviderInfo,
  geminiContents,
  geminiEndpoint,
  maskKey,
  parseChatMode,
  parseDirectProvider,
  probeDirect,
  sendChatCompletions,
  sendDirectMessage,
  sendGemini,
  type ChatCompletionsConfig,
  type DirectChatMessage,
  type SecretStorageShape,
} from "./directApi";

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
  assert.equal(geminiEndpoint("gemini-2.5-flash"), "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
});

test("provider table: Groq first, Copilot needs no key", () => {
  assert.equal(DIRECT_PROVIDERS[0].id, "groq");
  assert.equal(directProviderInfo("groq").defaultModel, "openai/gpt-oss-120b");
  assert.ok(directProviderInfo("groq").models.includes("llama-3.3-70b-versatile"));
  assert.equal(directProviderInfo("gemini").defaultModel, "gemini-2.5-flash");
  assert.equal(directProviderInfo("openai").defaultModel, "gpt-4o-mini");
  assert.equal(directProviderInfo("copilot").needsKey, false);
  assert.equal(directProviderInfo("copilot").models.length, 0);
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
        sendChatCompletions({ provider: "openai", model: "gpt-4o-mini", key: "sk_test", baseUrl }, [{ role: "user", content: "Hi" }]),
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
    const reply = await sendGemini({ provider: "gemini", model: "gemini-2.5-flash", key: "AIza_test", baseUrl }, messages);
    assert.equal(reply, "Hello from Gemini.");
    assert.equal(seen.url, "/models/gemini-2.5-flash:generateContent");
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
        sendGemini({ provider: "gemini", model: "gemini-2.5-flash", key: "AIza_test", baseUrl }, [{ role: "user", content: "Hi" }]),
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
      await sendDirectMessage({ provider: "gemini", model: "gemini-2.5-flash", key: "AIza_test", baseUrl }, [{ role: "user", content: "Hi" }]),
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
