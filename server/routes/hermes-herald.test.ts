import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import { createHerald } from "../hermes-herald.ts";
import type { RequestAuth } from "../request-auth.ts";
import { createHeraldRoutes } from "./hermes-herald.ts";
import { PASS, type RouteContext } from "./table.ts";

function setup() {
  const herald = createHerald({ deliver: async () => undefined });
  const route = createHeraldRoutes({ herald });
  let body: unknown;
  const call = async (method: string, path: string, payload?: unknown) => {
    body = payload;
    const sent: { status?: number; body?: unknown } = {};
    const url = new URL(path, "http://127.0.0.1");
    const out = await route({
      req: {} as IncomingMessage, res: {} as ServerResponse, url, path: url.pathname, method,
      auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth, readBody: (async () => body) as RouteContext["readBody"],
      json: ((_res: ServerResponse, status: number, value: unknown) => { sent.status = status; sent.body = value; }) as RouteContext["json"],
    });
    return { out, ...sent };
  };
  return { call, herald };
}

describe("herald routes", () => {
  it("dispatches async and lists the receipt", async () => {
    const { call } = setup();
    const { status, body } = await call("POST", "/api/herald/dispatch", { from: "chief", to: "coder", text: "Review the fix", mode: "async" });
    expect(status).toBe(200);
    expect((body as { receipt: { status: string } }).receipt.status).toBe("delivered");
    const listed = await call("GET", "/api/herald/receipts");
    expect(((listed.body as { receipts: unknown[] }).receipts)).toHaveLength(1);
  });

  it("refuses a dispatch to the same bot", async () => {
    const { call } = setup();
    const { status, body } = await call("POST", "/api/herald/dispatch", { from: "chief", to: "chief", text: "hi" });
    expect(status).toBe(400);
    expect((body as { error: string }).error).toContain("itself");
  });

  it("delivers a reply to a waiting synchronous dispatch", async () => {
    const { call } = setup();
    const pending = call("POST", "/api/herald/dispatch", { from: "chief", to: "coder", text: "Status?", mode: "sync", timeoutMs: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    const listed = await call("GET", "/api/herald/receipts");
    const id = ((listed.body as { receipts: { id: string }[] }).receipts)[0]!.id;
    const replied = await call("POST", "/api/herald/reply", { id, reply: "Half done." });
    expect(replied.status).toBe(200);
    const done = await pending;
    expect((done.body as { receipt: { status: string }; reply: string }).receipt.status).toBe("replied");
    expect((done.body as { reply: string }).reply).toBe("Half done.");
  });

  it("sends an agent-to-agent message", async () => {
    const { call } = setup();
    const { status, body } = await call("POST", "/api/herald/message", { fromBotId: "coder", toBotId: "reviewer", text: "Ready for review." });
    expect(status).toBe(200);
    expect((body as { message: { delivered: boolean } }).message.delivered).toBe(true);
  });

  it("passes unknown paths", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/herald/nope")).out).toBe(PASS);
  });
});
