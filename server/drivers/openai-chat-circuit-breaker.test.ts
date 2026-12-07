// The chat runtime's circuit breaker: repeated 5xx from one provider instance opens it, and the next
// turn fails fast without another request, so a dead provider stops burning retries.
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RuntimeEvent } from "../contracts.ts";
import { OpenAICompatDriver } from "./openai-compat.ts";

vi.mock("./retry.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./retry.ts")>();
  return { ...actual, computeBackoff: () => 0 };
});

afterEach(() => vi.unstubAllGlobals());

async function runTurn(instance: Awaited<ReturnType<typeof OpenAICompatDriver.create>>, threadId: string): Promise<RuntimeEvent[]> {
  const events: RuntimeEvent[] = [];
  instance.adapter.onEvent((event) => { if (event.threadId === threadId) events.push(event); });
  await instance.adapter.sendTurn({ threadId, text: "hi" });
  await vi.waitFor(() => {
    if (!events.some((event) => event.type === "turn.completed")) throw new Error("turn still running");
  });
  return events;
}

describe("openai-chat circuit breaker", () => {
  it("opens after repeated 5xx and fails the next turn without a request", async () => {
    let chatRequests = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL) =>
      String(url).endsWith("/chat/completions")
        ? (chatRequests++, new Response("boom", { status: 500 }))
        : new Response("", { status: 404 })));
    const instance = await OpenAICompatDriver.create({
      instanceId: "compat", displayName: "Compat", enabled: true,
      config: OpenAICompatDriver.decodeConfig({ url: "https://compat.example/v1", apiKeyEnv: "COMPAT_API_KEY", model: "compat-m3" }),
      environment: { COMPAT_API_KEY: "secret" },
    });
    try {
      const first = await runTurn(instance, "thread-1");
      expect(first.at(-1)).toMatchObject({ type: "turn.completed", ok: false });
      expect(chatRequests).toBe(3);
      const second = await runTurn(instance, "thread-2");
      expect(second.at(-1)).toMatchObject({ type: "turn.completed", ok: false });
      expect(second.find((event) => event.type === "runtime.error")).toMatchObject({ message: expect.stringContaining("temporarily unavailable") });
      expect(chatRequests).toBe(5);
      const third = await runTurn(instance, "thread-3");
      expect(third.at(-1)).toMatchObject({ type: "turn.completed", ok: false });
      expect(third.find((event) => event.type === "runtime.error")).toMatchObject({ message: expect.stringContaining("temporarily unavailable") });
      expect(chatRequests).toBe(5);
    } finally {
      await instance.dispose();
    }
  });

  it("stays closed while the provider answers", async () => {
    let chatRequests = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
      if (!String(url).endsWith("/chat/completions")) return new Response("", { status: 404 });
      chatRequests++;
      return new Response('data: {"choices":[{"index":0,"delta":{"content":"hi"}}]}\n\ndata: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":1}}\n\n',
        { status: 200, headers: { "content-type": "text/event-stream" } });
    }));
    const instance = await OpenAICompatDriver.create({
      instanceId: "compat", displayName: "Compat", enabled: true,
      config: OpenAICompatDriver.decodeConfig({ url: "https://compat.example/v1", apiKeyEnv: "COMPAT_API_KEY", model: "compat-m3" }),
      environment: { COMPAT_API_KEY: "secret" },
    });
    try {
      const events = await runTurn(instance, "thread-1");
      expect(events.at(-1)).toMatchObject({ type: "turn.completed", ok: true });
      expect(chatRequests).toBe(1);
    } finally {
      await instance.dispose();
    }
  });
});
