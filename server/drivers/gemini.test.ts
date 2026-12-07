import { createServer, type Server, type ServerResponse } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProviderInstance } from "../contracts.ts";
import { recordEvents } from "../testing/events.ts";
import { GeminiDriver, geminiLimitFacts } from "./gemini.ts";

type ChatBody = { model: string; messages: Array<Record<string, unknown>>; tools?: unknown[]; reasoning_effort?: string };
const fixtureKey = "AIzaSyFakeKeyForTestsOnly000000000000000";
const stream = (res: ServerResponse, chunks: unknown[]) => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.end(chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n");
};

describe("Gemini provider", () => {
  let server: Server;
  let base: string;
  let models: unknown;
  let reply: (body: ChatBody, res: ServerResponse) => void;
  let requests: Array<{ path: string; authorization?: string; body?: ChatBody }>;
  let instances: ProviderInstance[];

  beforeEach(async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("GOOGLE_API_KEY", "");
    vi.stubEnv("FAKE_GEMINI_RETRY_SCALE", "0");
    requests = [];
    instances = [];
    models = { data: [{ id: "gemini-3.8-flash" }] };
    reply = (_body, res) => stream(res, [{ choices: [{ delta: { content: "Hello." }, finish_reason: "stop" }] }]);
    server = createServer(async (req, res) => {
      const request = { path: req.url ?? "", authorization: req.headers.authorization, body: undefined as ChatBody | undefined };
      requests.push(request);
      if (request.path.endsWith("/models")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(models));
        return;
      }
      let text = "";
      for await (const chunk of req) text += chunk;
      request.body = JSON.parse(text) as ChatBody;
      reply(request.body, res);
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("fixture provider address missing");
    base = `http://127.0.0.1:${address.port}/v1beta/openai`;
  });

  afterEach(async () => {
    await Promise.all(instances.map(instance => instance.dispose()));
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    vi.unstubAllEnvs();
  });

  const create = async (config = {}, environment = { GEMINI_API_KEY: fixtureKey }) => {
    const instance = await GeminiDriver.create({ instanceId: "gemini-fixture", displayName: "Gemini", enabled: true,
      config: GeminiDriver.decodeConfig(config), environment });
    instances.push(instance);
    return instance;
  };

  it("defaults to the free tier, labels paid models, and never sends an unkeyed turn", async () => {
    expect(GeminiDriver.defaultConfig().url).toBe("https://generativelanguage.googleapis.com/v1beta/openai");
    expect(GeminiDriver.models.default).toBe("gemini-3.8-flash");
    expect(GeminiDriver.models.options.map(option => option.id)).toEqual([
      "gemini-3.8-flash", "gemini-4-hydrogen", "gemini-3.5-flash-lite", "gemini-4-carbon", "gemini-4-neon",
    ]);
    expect(GeminiDriver.models.options.filter(option => option.label.includes("(paid)")).map(option => option.id))
      .toEqual(["gemini-4-carbon", "gemini-4-neon"]);
    for (const option of GeminiDriver.models.options) expect(option.effortLevels).toEqual(["low", "medium", "high"]);
    expect(() => GeminiDriver.decodeConfig({ url: "http://provider.example.test/v1" })).toThrow("HTTPS");
    expect(() => GeminiDriver.decodeConfig({ tools: "false" })).toThrow();
    const instance = await create({ url: base }, { GEMINI_API_KEY: "" });
    const recorder = recordEvents(instance.adapter);
    try {
      expect(await instance.snapshot()).toMatchObject({ state: "unavailable", reason: expect.stringContaining("Gemini API key") });
      await expect(instance.adapter.sendTurn({ threadId: "missing", text: "Hello" })).rejects.toThrow("Gemini API key");
      expect(requests).toHaveLength(0);
    } finally { recorder.stop(); }
  });

  it("offers images and computer tools: Gemini models are multimodal with function calling", async () => {
    const instance = await create({ url: base });
    const capabilities = instance.adapter.capabilities;
    expect(capabilities.images).toBe(true);
    expect(capabilities.nativeImageInput).toBe(true);
    expect(capabilities.computerMcp).toBe(true);
    expect(capabilities.browserMcp).toBe(true);
  });

  it("does not send the server's Gemini key to a custom instance host", async () => {
    vi.stubEnv("GEMINI_API_KEY", fixtureKey);
    const instance = await create({ url: base }, { GEMINI_API_KEY: "" });
    await instance.refreshModels?.();
    expect(await instance.snapshot()).toMatchObject({ state: "unavailable" });
    expect(requests).toHaveLength(0);
    const unkeyed = await GeminiDriver.create({ instanceId: "custom", displayName: "Custom Gemini", enabled: true,
      config: GeminiDriver.decodeConfig({ url: base }), environment: {} });
    instances.push(unkeyed);
    expect(await unkeyed.snapshot()).toMatchObject({ state: "unavailable" });
    expect(requests).toHaveLength(0);
  });

  it("discovers usable chat models, drops non-chat and deprecated ones, and keeps the last catalog after malformed refreshes", async () => {
    models = { data: [
      { id: "gemini-3.8-flash", context_window: 1048576 },
      { id: "gemini-4-hydrogen" },
      { id: "gemini-4-carbon" },
      { id: "gemini-embedding-001" },
      { id: "gemini-nano-banana-2.1" },
      { id: "gemini-4-live" },
      { id: "gemini-4-argon" },
      { id: "imagen-4.0-generate-001" },
      { id: "veo-3.1" },
      { id: "gemini-2.5-flash" }, { id: "gemini-2.5-flash" },
      null, { id: " " }, { id: 7 }, { id: "bad-context", context_window: -1 },
    ] };
    const instance = await create({ url: base });
    await instance.refreshModels?.();
    expect(instance.models).toEqual({ default: "gemini-3.8-flash", options: [
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", contextWindow: 1048576, effortLevels: ["low", "medium", "high"] },
      { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", contextWindow: 1048576, effortLevels: ["low", "medium", "high"] },
      { id: "gemini-4-carbon", label: "Gemini 4 Carbon (paid)", contextWindow: 1048576, effortLevels: ["low", "medium", "high"] },
      { id: "gemini-2.5-flash", label: "gemini-2.5-flash", effortLevels: ["low", "medium", "high"] },
    ] });
    expect(requests.every(request => request.path === "/v1beta/openai/models" && request.authorization === `Bearer ${fixtureKey}`)).toBe(true);
    const previous = instance.models;
    for (const malformed of [null, { data: "wrong" }, { data: [] }]) {
      models = malformed;
      await instance.refreshModels?.();
      expect(instance.models).toEqual(previous);
    }
  });

  it("sends the chosen thinking level as reasoning_effort, and none by default", async () => {
    const instance = await create({ url: base });
    const recorder = recordEvents(instance.adapter);
    try {
      await instance.adapter.sendTurn({ threadId: "thinking", text: "Plan this.", effort: "high" });
      expect(await recorder.until(event => event.type === "turn.completed")).toMatchObject({ ok: true });
      const high = requests.find(request => request.path.endsWith("/chat/completions"))!;
      expect(high.body).toMatchObject({ model: "gemini-3.8-flash", reasoning_effort: "high" });
      await instance.adapter.sendTurn({ threadId: "default", text: "Hi." });
      expect(await recorder.until(event => event.type === "turn.completed" && event.threadId === "default")).toMatchObject({ ok: true });
      const plain = requests.filter(request => request.path.endsWith("/chat/completions")).at(-1)!;
      expect(plain.body).not.toHaveProperty("reasoning_effort");
    } finally { recorder.stop(); }
  });

  it("reads a 429 as the engine's limit, so the next turn falls over to a backup provider", async () => {
    expect(geminiLimitFacts("Gemini HTTP 429: Resource has been exhausted")).toEqual({ limit: "engine" });
    expect(geminiLimitFacts("Gemini HTTP 429: retry-delay 30s")).toMatchObject({ limit: "engine" });
    expect(geminiLimitFacts("Gemini HTTP 401: bad key")).toBeUndefined();
    reply = (_body, res) => {
      res.writeHead(429, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Resource has been exhausted (e.g. check quota).", code: 429, status: "RESOURCE_EXHAUSTED" } }));
    };
    const instance = await create({ url: base });
    const recorder = recordEvents(instance.adapter);
    try {
      await instance.adapter.sendTurn({ threadId: "limited", text: "Hello" });
      expect(await recorder.until(event => event.type === "turn.completed")).toMatchObject({ ok: false });
      expect(requests.filter(request => request.path.endsWith("/chat/completions"))).toHaveLength(3);
      expect(recorder.events.find(event => event.type === "runtime.error")).toMatchObject({
        message: expect.stringContaining("free tier hit its rate limit"),
        limit: "engine",
      });
    } finally { recorder.stop(); }
  }, 20_000);

  it("reports a rejected key without exposing it in canonical errors", async () => {
    reply = (_body, res) => {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: `API key not valid: ${fixtureKey}` } }));
    };
    const instance = await create({ url: base });
    const recorder = recordEvents(instance.adapter);
    try {
      await instance.adapter.sendTurn({ threadId: "rejected", text: "Hello" });
      expect(await recorder.until(event => event.type === "turn.completed")).toMatchObject({ ok: false });
      expect(JSON.stringify(recorder.events)).not.toContain(fixtureKey);
      expect(await instance.snapshot()).toMatchObject({ authenticated: false });
    } finally { recorder.stop(); }
  });

  it("reports usage from a non-streaming helper response", async () => {
    reply = (_body, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ model: "gemini-3.8-flash", choices: [{ message: { content: "Short summary." }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 2, prompt_tokens_details: { cached_tokens: 4 } } }));
    };
    const instance = await create({ url: base });
    const onUsage = vi.fn();
    expect(await instance.generateText!("Summarize", { onUsage })).toBe("Short summary.");
    expect(onUsage).toHaveBeenCalledWith(expect.objectContaining({ model: "gemini-3.8-flash", input: 10, output: 2, cachedInput: 4 }));
  });
});
