import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it, vi } from "vitest";

import { recordEvents } from "../testing/events.ts";
import { forgetServedModels } from "./ollama-context.ts";
import { forgetOllamaAnswers } from "./ollama.ts";
import { MAX_REASONING_BUDGET, OpenAICompatDriver, isReasoningBudget } from "./openai-compat.ts";

// A local server takes the long idle timeout, past Node's 300 s fetch limit, so the runtime sends through
// fetchPastLimit (undici) instead of the global fetch these tests stub. Route it back through the stubbed
// global fetch here: the tests verify the driver's behaviour, not undici's transport.
vi.mock("./openai-chat-fetch.ts", async (importOriginal) => {
  const original = await importOriginal<typeof import("./openai-chat-fetch.ts")>();
  return { ...original, fetchPastLimit: (url: string, init: RequestInit) => fetch(url, init) };
});

const running: Server[] = [];

afterEach(async () => {
  forgetOllamaAnswers();
  forgetServedModels();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const server of running.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

/** A server speaking the OpenAI-compatible chat, recording each chat request body. */
async function fakeChatServer(handler: (path: string) => Response | null) {
  const chats: Array<Record<string, unknown>> = [];
  const server = createServer(async (request, response) => {
    let data = "";
    for await (const part of request) data += part.toString();
    const path = request.url ?? "";
    if (path === "/v1/chat/completions") {
      chats.push(JSON.parse(data) as Record<string, unknown>);
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: "Hi." }, finish_reason: "stop" }] })}\n\n`);
      return response.end("data: [DONE]\n\n");
    }
    const answered = handler(path);
    if (!answered) {
      response.writeHead(404, { "content-type": "application/json" });
      return response.end(JSON.stringify({ error: "not found" }));
    }
    response.writeHead(answered.status, { "content-type": "application/json" });
    return response.end(await answered.text());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  running.push(server);
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, chats };
}

const sse = (text: string) => new Response(
  `data: ${JSON.stringify({ choices: [{ delta: { content: text }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`,
  { headers: { "content-type": "text/event-stream" } },
);

/** A turn is only done when its completed event arrives; sendTurn resolves when the turn starts. */
async function runTurn(instance: Awaited<ReturnType<typeof OpenAICompatDriver.create>>, model: string) {
  const recorder = recordEvents(instance.adapter);
  const threadId = randomUUID();
  try {
    const started = instance.adapter.sendTurn({ threadId, text: "hi", model });
    await recorder.until((event) => event.type === "turn.completed" && event.threadId === threadId);
    await started;
  } finally {
    recorder.stop();
    await instance.dispose();
  }
}

describe("reasoningBudget", () => {
  it("accepts 0 to the maximum and rejects anything else", () => {
    expect(isReasoningBudget(0)).toBe(true);
    expect(isReasoningBudget(80)).toBe(true);
    expect(isReasoningBudget(MAX_REASONING_BUDGET)).toBe(true);
    for (const bad of [-1, 2.5, "80", Number.NaN, MAX_REASONING_BUDGET + 1]) expect(isReasoningBudget(bad)).toBe(false);
    expect(OpenAICompatDriver.decodeConfig({ url: "http://127.0.0.1:8080/v1", reasoningBudget: 80 }).reasoningBudget).toBe(80);
    expect(OpenAICompatDriver.decodeConfig({ url: "http://127.0.0.1:8080/v1" }).reasoningBudget).toBeUndefined();
    for (const bad of [-1, 2.5, "80"]) {
      expect(() => OpenAICompatDriver.decodeConfig({ url: "http://127.0.0.1:8080/v1", reasoningBudget: bad })).toThrow("reasoningBudget");
    }
  });

  it("sends the budget to a local llama-server and nowhere else", async () => {
    const local = await fakeChatServer(() => null);
    const localBudget = await OpenAICompatDriver.create({
      instanceId: "llama", displayName: "llama-server", enabled: true,
      config: OpenAICompatDriver.decodeConfig({ url: `${local.url}/v1`, key: "local", model: "qwen3.5:4b", reasoningBudget: 80 }),
      environment: {},
    });
    await runTurn(localBudget, "qwen3.5:4b");
    expect(local.chats).toHaveLength(1);
    expect(local.chats[0]).toMatchObject({ model: "qwen3.5:4b", reasoning_budget_tokens: 80 });

    const localUnset = await fakeChatServer(() => null);
    const localNoBudget = await OpenAICompatDriver.create({
      instanceId: "llama-unset", displayName: "llama-server", enabled: true,
      config: OpenAICompatDriver.decodeConfig({ url: `${localUnset.url}/v1`, key: "local", model: "qwen3.5:4b" }),
      environment: {},
    });
    await runTurn(localNoBudget, "qwen3.5:4b");
    expect(localUnset.chats[0]).not.toHaveProperty("reasoning_budget_tokens");
  });

  it("does not send the budget to Ollama, which has no per-request budget", async () => {
    const ollama = await fakeChatServer((path) => {
      if (path === "/api/version") return Response.json({ version: "0.12.6" });
      if (path === "/api/tags") return Response.json({ models: [{ name: "qwen3.5:4b", size: 3_300_000_000, details: { family: "qwen3.5", parameter_size: "4.0B", quantization_level: "Q4_K_M" } }] });
      if (path === "/api/show") return Response.json({ capabilities: ["completion", "tools"], model_info: { "qwen3.5.context_length": 262_144 } });
      if (path === "/api/ps") return Response.json({ models: [] });
      if (path === "/api/create") return Response.json({ status: "success" });
      return null;
    });
    const instance = await OpenAICompatDriver.create({
      instanceId: "ollama-budget", displayName: "Ollama", enabled: true,
      config: OpenAICompatDriver.decodeConfig({ url: `${ollama.url}/v1`, catalog: "ollama", key: "ollama", model: "qwen3.5:4b", reasoningBudget: 80 }),
      environment: {},
    });
    await runTurn(instance, "qwen3.5:4b");
    expect(ollama.chats).toHaveLength(1);
    expect(ollama.chats[0]).not.toHaveProperty("reasoning_budget_tokens");
  });

  it("does not send the budget to a hosted endpoint", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/models")) return Response.json({ data: [] });
      bodies.push(JSON.parse(String(init?.body)));
      return sse("Hi.");
    }));
    const instance = await OpenAICompatDriver.create({
      instanceId: "hosted-budget", displayName: "Hosted", enabled: true,
      config: OpenAICompatDriver.decodeConfig({ url: "https://api.example.com/v1", key: "k", model: "remote-model", reasoningBudget: 80 }),
      environment: {},
    });
    await runTurn(instance, "remote-model");
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toHaveProperty("reasoning_budget_tokens");
  });
});
