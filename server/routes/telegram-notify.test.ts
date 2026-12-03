import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import type { RequestAuth } from "../request-auth.ts";
import { createTelegramNotifier, type TelegramSender } from "../telegram-notify.ts";
import { createTelegramNotifyRoutes } from "./telegram-notify.ts";
import { PASS, type RouteContext } from "./table.ts";

function setup(notifier = createTelegramNotifier({ chatId: "", sender: { send: async () => null } as TelegramSender })) {
  const route = createTelegramNotifyRoutes({ notifier });
  const call = async (method: string, path: string) => {
    const sent: { status?: number; body?: unknown } = {};
    const url = new URL(path, "http://127.0.0.1");
    const out = await route({
      req: {} as IncomingMessage, res: {} as ServerResponse, url, path: url.pathname, method,
      auth: { kind: "loopback", scopes: ["admin"] } as RequestAuth, readBody: (async () => undefined) as RouteContext["readBody"],
      json: ((_res: ServerResponse, status: number, value: unknown) => { sent.status = status; sent.body = value; }) as RouteContext["json"],
    });
    return { out, ...sent };
  };
  return { call };
}

describe("GET /api/telegram-notify/status", () => {
  it("reports not-configured with no chat id", async () => {
    const { call } = setup();
    const { status, body } = await call("GET", "/api/telegram-notify/status");
    expect(status).toBe(200);
    expect(body).toMatchObject({ configured: false, sent: 0, failed: 0 });
  });

  it("reports the notifier's live counts", async () => {
    const sender: TelegramSender = { send: async () => ({ messageId: 7 }) };
    const notifier = createTelegramNotifier({ chatId: "123", sender });
    await notifier.notifyTurnStart("Muse", "hello");
    const { call } = setup(notifier);
    const { body } = await call("GET", "/api/telegram-notify/status");
    expect(body).toMatchObject({ configured: true, chatId: "123", sent: 1 });
  });

  it("refuses other methods and passes other paths", async () => {
    const { call } = setup();
    expect((await call("POST", "/api/telegram-notify/status")).status).toBe(405);
    expect((await call("GET", "/api/telegram-notify/other")).out).toBe(PASS);
  });
});
