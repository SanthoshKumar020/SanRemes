import { describe, expect, it } from "vitest";

import { createSessionModeRoutes } from "./session-mode.ts";
import { clearSessionMode } from "../readonly-guard.ts";
import type { RouteHandler } from "./table.ts";

interface Sent { status: number; body: unknown }

function harness() {
  const handler = createSessionModeRoutes();
  const sent: Sent[] = [];
  const ctx = (path: string, method: string, body?: unknown): Parameters<RouteHandler>[0] => ({
    req: { headers: {} },
    res: {},
    url: new URL(`http://127.0.0.1${path}`),
    path: path.split("?")[0]!,
    method,
    auth: { kind: "loopback", trust: "service" },
    json: (_res: unknown, status: number, value: unknown) => { sent.push({ status, body: value }); },
    readBody: async () => body ?? {},
  } as unknown as Parameters<RouteHandler>[0]);
  return { handler, sent, ctx };
}

describe("createSessionModeRoutes", () => {
  it("reads a thread's mode, defaulting to normal", async () => {
    const { handler, sent, ctx } = harness();
    await handler(ctx("/api/session-mode?threadId=thread-mode-get", "GET"));
    expect(sent).toEqual([{ status: 200, body: { threadId: "thread-mode-get", mode: "normal" } }]);
  });

  it("sets Ask, Debug and Plan, and refuses an unknown mode", async () => {
    const { handler, sent, ctx } = harness();
    for (const mode of ["read-only", "debug", "plan"] as const) {
      await handler(ctx("/api/session-mode", "POST", { threadId: "thread-mode-set", mode }));
      expect(sent.at(-1)).toEqual({ status: 200, body: { threadId: "thread-mode-set", mode } });
    }
    await handler(ctx("/api/session-mode?threadId=thread-mode-set", "GET"));
    expect(sent.at(-1)).toEqual({ status: 200, body: { threadId: "thread-mode-set", mode: "plan" } });
    await handler(ctx("/api/session-mode", "POST", { threadId: "thread-mode-set", mode: "loud" }));
    expect(sent.at(-1)?.status).toBe(400);
    await handler(ctx("/api/session-mode?threadId=thread-mode-set", "GET"));
    expect(sent.at(-1)).toEqual({ status: 200, body: { threadId: "thread-mode-set", mode: "plan" } });
    clearSessionMode("thread-mode-set");
  });

  it("requires a thread id", async () => {
    const { handler, sent, ctx } = harness();
    await handler(ctx("/api/session-mode", "GET"));
    expect(sent.at(-1)?.status).toBe(400);
    await handler(ctx("/api/session-mode", "POST", { mode: "debug" }));
    expect(sent.at(-1)?.status).toBe(400);
  });
});
