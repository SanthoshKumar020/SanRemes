import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { Decider } from "../decider/index.ts";
import { recordEvents } from "../testing/events.ts";
import { autoRouteOptions } from "../turn-route.ts";
import { BUILT_IN_DRIVERS } from "./builtIn.ts";
import { decodeConfig, OllamaDriver } from "./ollama-driver.ts";
import { forgetOllamaAnswers } from "./ollama.ts";
import { forgetServedModels } from "./ollama-context.ts";

const GB = 1024 ** 3;

afterEach(() => {
  forgetServedModels();
  forgetOllamaAnswers();
  vi.unstubAllEnvs();
});

/** A stub Ollama server: its own API for the model list, the OpenAI-compatible routes for the turn. */
async function stubOllama() {
  const sent: string[] = [];
  const created: string[] = [];
  const http = createServer(async (request, response) => {
    let data = "";
    for await (const part of request) data += part.toString();
    const path = request.url ?? "";
    const json = (body: unknown) => { response.setHeader("content-type", "application/json"); response.end(JSON.stringify(body)); };
    if (path === "/api/version") return json({ version: "0.40.13" });
    if (path === "/api/tags") return json({ models: [{ name: "qwen3:4b", size: 3 * GB }, { name: "llama3.2:3b", size: 2 * GB }] });
    if (path === "/api/show") return json({ capabilities: ["completion", "tools"], model_info: { "qwen3.context_length": 262_144 } });
    if (path === "/api/ps") return json({ models: [] });
    if (path === "/api/create") { created.push((JSON.parse(data) as { model: string }).model); return json({ status: "success" }); }
    if (path === "/v1/chat/completions") {
      sent.push((JSON.parse(data) as { model: string }).model);
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: "Hi." }, finish_reason: "stop" }] })}\n\n`);
      return response.end("data: [DONE]\n\n");
    }
    response.statusCode = 404;
    response.end("{}");
  });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  const { port } = http.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  const instance = await OllamaDriver.create({
    instanceId: randomUUID(), displayName: "Ollama", enabled: true,
    config: decodeConfig({ url }), environment: {},
  });
  const stop = async () => {
    await instance.dispose();
    http.closeAllConnections();
    await new Promise<void>((resolve) => http.close(() => resolve()));
  };
  return { instance, sent, created, stop };
}

describe("decodeConfig", () => {
  it("defaults to this computer's Ollama server, on Ollama's catalog, with no key", () => {
    expect(decodeConfig({})).toMatchObject({ url: "http://127.0.0.1:11434", catalog: "ollama", apiKeyEnv: "OPENAI_COMPAT_API_KEY" });
    expect(decodeConfig({}).model).toBeUndefined();
    expect(decodeConfig({}).key).toBeUndefined();
  });

  it("keeps an address the instance names, and always stays on Ollama's catalog", () => {
    expect(decodeConfig({ url: "http://gpu-box.local:8080/", catalog: "openai" })).toMatchObject({ url: "http://gpu-box.local:8080", catalog: "ollama" });
  });

  it("keeps a model and routing the instance names", () => {
    expect(decodeConfig({ model: "gemma3:4b", provider: "auto" })).toMatchObject({ model: "gemma3:4b", provider: "auto" });
  });

  it("never inherits the workspace OpenAI-compatible model, provider or address", () => {
    vi.stubEnv("OPENAI_COMPAT_URL", "https://openrouter.ai/api/v1");
    vi.stubEnv("OPENAI_COMPAT_MODEL", "gpt-5");
    vi.stubEnv("OPENAI_COMPAT_PROVIDER", "openai");
    expect(decodeConfig({})).toMatchObject({ url: "http://127.0.0.1:11434", catalog: "ollama" });
    expect(decodeConfig({}).model).toBeUndefined();
    expect(decodeConfig({}).provider).toBeUndefined();
  });

  it("still rejects what the shared config rejects", () => {
    expect(() => decodeConfig({ tools: "yes" })).toThrow("tools must be a boolean");
    expect(() => decodeConfig({ managedModels: [] })).toThrow("Invalid managed models.");
  });
});

describe("defaultConfig", () => {
  it("produces a working Ollama instance: this computer's server, Ollama's catalog", () => {
    expect(OllamaDriver.defaultConfig()).toMatchObject({ url: "http://127.0.0.1:11434", catalog: "ollama" });
    expect(OllamaDriver.defaultConfig()).toEqual(decodeConfig({}));
  });
});

describe("registration", () => {
  it("resolves driverKind ollama to this driver", () => {
    expect(BUILT_IN_DRIVERS.some((driver) => driver.driverKind === "ollama")).toBe(true);
    expect(BUILT_IN_DRIVERS.find((driver) => driver.driverKind === "ollama")).toBe(OllamaDriver);
  });

  it("names Ollama, needs no key, and points at Ollama's own download", () => {
    expect(OllamaDriver.metadata.displayName).toBe("Ollama");
    expect(OllamaDriver.metadata.supportsMultipleInstances).toBe(true);
    expect(OllamaDriver.install?.docsUrl).toBe("https://ollama.com/download");
    expect(OllamaDriver.install?.settings).toBeUndefined();
    expect(OllamaDriver.install?.signInCommand).toBeUndefined();
  });
});

describe("create", () => {
  it("lists the stub server's models under driverKind ollama, with no key", async () => {
    const f = await stubOllama();
    try {
      expect(f.instance.driverKind).toBe("ollama");
      expect(f.instance.models.default).toBe("qwen3:4b");
      expect(f.instance.models.options.map((option) => option.id)).toEqual(["qwen3:4b", "llama3.2:3b"]);
      expect((await f.instance.snapshot()).state).toBe("available");
    } finally { await f.stop(); }
  });

  it("runs a turn on the stub server, and its events carry driverKind ollama", async () => {
    const f = await stubOllama();
    try {
      const recorder = recordEvents(f.instance.adapter);
      await f.instance.adapter.sendTurn({ threadId: randomUUID(), text: "hi", model: "qwen3:4b" });
      const completed = await recorder.until((event) => event.type === "turn.completed");
      expect(completed.provider).toBe("ollama");
      expect(f.created).toHaveLength(1);
      expect(f.sent).toEqual(f.created);
      expect(f.sent[0]).toMatch(/^qwen3:4b-sanremes-\d+k$/);
      recorder.stop();
    } finally { await f.stop(); }
  });

  it("offers the bot's model as the auto-router's local model", async () => {
    const f = await stubOllama();
    try {
      const options = autoRouteOptions({ decider: {} as unknown as Decider, model: "qwen3:4b", fallbacks: [], instance: f.instance });
      expect(options.localModel).toBe("qwen3:4b");
    } finally { await f.stop(); }
  });
});
