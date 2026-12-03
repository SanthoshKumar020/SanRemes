import { describe, expect, it } from "vitest";

import {
  LANGFUSE_MASKED,
  buildLangfuseBatch,
  langfuseEnabled,
  langfuseEndpoint,
  langfuseTurnEvent,
  recordLangfuseTurn,
  type LangfuseTurnEvent,
} from "./langfuse.ts";
import type { UsageRow } from "./usage-ledger.ts";

const EVENT: LangfuseTurnEvent = {
  turnId: "turn-1",
  startedAt: "2026-12-03T10:00:00.000Z",
  endedAt: "2026-12-03T10:00:04.500Z",
  driver: "claude",
  model: "claude-opus-4-5",
  input: 1200,
  output: 300,
  cachedInput: 800,
  costUsd: 0.02,
  trigger: "owner",
};

function usageRow(overrides: Partial<UsageRow> = {}): UsageRow {
  return {
    at: "2026-12-03T10:00:04.500Z",
    botId: "bot-1",
    botName: "Assistant",
    threadId: "thread-1",
    instanceId: "instance-1",
    driverKind: "claude",
    model: "claude-opus-4-5",
    input: 1200,
    output: 300,
    cachedInput: 800,
    costUsd: 0.02,
    trigger: { kind: "owner" },
    turnId: "turn-1",
    startedAt: "2026-12-03T10:00:00.000Z",
    endedAt: "2026-12-03T10:00:04.500Z",
    ...overrides,
  };
}

describe("langfuseEnabled", () => {
  it("is off without config, without the switch, or without both keys", () => {
    expect(langfuseEnabled(undefined)).toBe(false);
    expect(langfuseEnabled({})).toBe(false);
    expect(langfuseEnabled({ enabled: true })).toBe(false);
    expect(langfuseEnabled({ enabled: true, publicKey: "pk" })).toBe(false);
    expect(langfuseEnabled({ enabled: true, secretKey: "sk" })).toBe(false);
    expect(langfuseEnabled({ enabled: false, publicKey: "pk", secretKey: "sk" })).toBe(false);
    expect(langfuseEnabled({ enabled: true, publicKey: "  ", secretKey: "sk" })).toBe(false);
  });

  it("is on only with the switch and both keys", () => {
    expect(langfuseEnabled({ enabled: true, publicKey: "pk", secretKey: "sk" })).toBe(true);
  });
});

describe("langfuseEndpoint", () => {
  it("defaults to Langfuse Cloud", () => {
    expect(langfuseEndpoint(undefined)).toBe("https://cloud.langfuse.com/api/public/ingestion");
    expect(langfuseEndpoint({ enabled: true })).toBe("https://cloud.langfuse.com/api/public/ingestion");
  });

  it("accepts a self-hosted address and drops its trailing slash", () => {
    expect(langfuseEndpoint({ url: "https://langfuse.example.com/" })).toBe("https://langfuse.example.com/api/public/ingestion");
    expect(langfuseEndpoint({ url: "http://127.0.0.1:3000" })).toBe("http://127.0.0.1:3000/api/public/ingestion");
  });

  it("rejects a non-http address and garbage", () => {
    expect(langfuseEndpoint({ url: "ftp://example.com" })).toBeNull();
    expect(langfuseEndpoint({ url: "not a url" })).toBeNull();
  });
});

describe("buildLangfuseBatch", () => {
  it("builds a trace and a generation with masked content and no message text", () => {
    const batch = buildLangfuseBatch(EVENT);
    expect(batch).toHaveLength(2);
    const [trace, generation] = batch as Array<Record<string, unknown>>;
    expect(trace?.type).toBe("trace-create");
    expect(trace?.id).toBe("turn-1");
    expect(trace?.name).toBe("sanremes-turn");
    expect(trace?.timestamp).toBe("2026-12-03T10:00:00.000Z");
    expect(generation?.type).toBe("generation-create");
    expect(generation?.traceId).toBe("turn-1");
    expect(generation?.startTime).toBe("2026-12-03T10:00:00.000Z");
    expect(generation?.endTime).toBe("2026-12-03T10:00:04.500Z");
    expect(generation?.model).toBe("claude-opus-4-5");
    expect(generation?.usage).toEqual({ input: 1200, output: 300 });
    expect(generation?.input).toBe(LANGFUSE_MASKED);
    expect(generation?.output).toBe(LANGFUSE_MASKED);
    expect(JSON.stringify(batch)).not.toContain("secret prompt");
    expect(JSON.stringify(batch)).not.toContain("Assistant");
    expect(JSON.stringify(batch)).not.toContain("thread-1");
  });

  it("carries latency inputs as metadata, not identities", () => {
    const batch = buildLangfuseBatch(EVENT);
    const trace = batch[0] as { metadata: Record<string, unknown> };
    expect(trace.metadata).toEqual({
      driver: "claude",
      model: "claude-opus-4-5",
      trigger: "owner",
      inputTokens: 1200,
      outputTokens: 300,
      cachedInputTokens: 800,
      costUsd: 0.02,
    });
  });

  it("falls back to a single timestamp when the turn has no usable times", () => {
    const batch = buildLangfuseBatch({ ...EVENT, startedAt: "nope", endedAt: "nope" });
    const generation = batch[1] as { startTime: string; endTime: string };
    expect(generation.startTime).toBe(generation.endTime);
  });
});

describe("langfuseTurnEvent", () => {
  it("returns null for a row with no turn", () => {
    expect(langfuseTurnEvent(usageRow({ turnId: undefined }))).toBeNull();
  });

  it("maps a booked row, keeping only the trigger's kind", () => {
    const event = langfuseTurnEvent(usageRow({ trigger: { kind: "user", email: "someone@example.com" } }));
    expect(event?.turnId).toBe("turn-1");
    expect(event?.trigger).toBe("user");
    expect(JSON.stringify(event)).not.toContain("someone@example.com");
    expect(event?.startedAt).toBe("2026-12-03T10:00:00.000Z");
    expect(event?.endedAt).toBe("2026-12-03T10:00:04.500Z");
  });

  it("falls back to the row's time when the trace has no times", () => {
    const event = langfuseTurnEvent(usageRow({ startedAt: undefined, endedAt: undefined }));
    expect(event?.startedAt).toBe("2026-12-03T10:00:04.500Z");
    expect(event?.endedAt).toBe("2026-12-03T10:00:04.500Z");
  });
});

describe("recordLangfuseTurn", () => {
  it("sends nothing while tracing is off", async () => {
    let called = 0;
    const send = (async () => { called += 1; return { ok: true } as Response; }) as typeof fetch;
    expect(await recordLangfuseTurn({ enabled: false, publicKey: "pk", secretKey: "sk" }, usageRow(), send)).toBe(false);
    expect(await recordLangfuseTurn(undefined, usageRow(), send)).toBe(false);
    expect(called).toBe(0);
  });

  it("posts the masked batch with Basic auth to the ingestion endpoint", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const send = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return { ok: true } as Response; }) as typeof fetch;
    expect(await recordLangfuseTurn({ enabled: true, publicKey: "pk-lf-123", secretKey: "sk-lf-456" }, usageRow(), send)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://cloud.langfuse.com/api/public/ingestion");
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers["content-type"]).toBe("application/json");
    expect(headers.authorization).toBe(`Basic ${Buffer.from("pk-lf-123:sk-lf-456").toString("base64")}`);
    const body = JSON.parse(String(calls[0]?.init.body)) as { batch: unknown[] };
    expect(body.batch).toHaveLength(2);
    expect(JSON.stringify(body)).not.toContain("Assistant");
    expect(JSON.stringify(body)).toContain(LANGFUSE_MASKED);
  });

  it("never throws when the send fails or the server refuses", async () => {
    const failing = (async () => { throw new Error("network down"); }) as typeof fetch;
    expect(await recordLangfuseTurn({ enabled: true, publicKey: "pk", secretKey: "sk" }, usageRow(), failing)).toBe(false);
    const refusing = (async () => ({ ok: false, status: 401 }) as Response) as typeof fetch;
    expect(await recordLangfuseTurn({ enabled: true, publicKey: "pk", secretKey: "sk" }, usageRow(), refusing)).toBe(false);
  });

  it("sends nothing for a row with no turn", async () => {
    let called = 0;
    const send = (async () => { called += 1; return { ok: true } as Response; }) as typeof fetch;
    expect(await recordLangfuseTurn({ enabled: true, publicKey: "pk", secretKey: "sk" }, usageRow({ turnId: undefined }), send)).toBe(false);
    expect(called).toBe(0);
  });
});
