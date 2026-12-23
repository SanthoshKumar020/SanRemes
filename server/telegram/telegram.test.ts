import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { handleTelegramText, type TelegramCommandDeps } from "./telegram-commands.ts";
import { PairManager } from "./telegram-pair.ts";
import { createTelegramHost, type TelegramHostDeps } from "./telegram-routes.ts";
import type { RelaySocket } from "./telegram-relay-client.ts";

const FAKE_TOKEN = `123456789:${"x".repeat(30)}`;

function commandDeps(overrides: Partial<TelegramCommandDeps> = {}): TelegramCommandDeps {
  return {
    linkedChatId: () => 42,
    tryPair: () => false,
    status: () => "status!",
    companies: () => "companies!",
    needs: () => "needs!",
    ask: async (text) => `asked: ${text}`,
    pause: () => "paused!",
    resume: () => "resumed!",
    unlink: () => "unlinked!",
    ...overrides,
  };
}

describe("pairing", () => {
  it("consumes a code exactly once and expires after 3 minutes", () => {
    let now = 1_000_000;
    const pair = new PairManager(() => now);
    const created = pair.create();
    expect(pair.consume("wrong-code")).toBe(false);
    expect(pair.consume(created.code)).toBe(true);
    expect(pair.consume(created.code)).toBe(false);
    expect(pair.state()?.status).toBe("linked");

    const second = pair.create();
    now += 3 * 60_000;
    expect(pair.state()?.status).toBe("expired");
    expect(pair.consume(second.code)).toBe(false);
  });

  it("cancel blocks consumption", () => {
    const pair = new PairManager();
    const created = pair.create();
    pair.cancel();
    expect(pair.consume(created.code)).toBe(false);
    expect(pair.state()?.status).toBe("cancelled");
  });
});

describe("commands", () => {
  it("rejects unlinked chats and unknown commands", async () => {
    const deps = commandDeps();
    expect(await handleTelegramText({ chatId: 7, username: null, text: "/status" }, deps)).toContain("not linked");
    expect(await handleTelegramText({ chatId: 42, username: null, text: "/rm -rf" }, deps)).toContain("Unknown command");
    expect(await handleTelegramText({ chatId: 42, username: null, text: "hello" }, deps)).toContain("Unknown command");
  });

  it("runs the allowlist for the linked chat", async () => {
    const deps = commandDeps();
    expect(await handleTelegramText({ chatId: 42, username: null, text: "/status" }, deps)).toBe("status!");
    expect(await handleTelegramText({ chatId: 42, username: null, text: "/ask@SomeBot what next?" }, deps)).toBe("asked: what next?");
    expect(await handleTelegramText({ chatId: 42, username: null, text: "/ask" }, deps)).toContain("Usage");
    expect(await handleTelegramText({ chatId: 42, username: null, text: "/help" }, deps)).toContain("/companies");
  });

  it("pairs through /start with a valid code only", async () => {
    const deps = commandDeps({ linkedChatId: () => null, tryPair: (code) => code === "good-code" });
    expect(await handleTelegramText({ chatId: 9, username: null, text: "/start bad" }, deps)).toContain("expired or already used");
    expect(await handleTelegramText({ chatId: 9, username: null, text: "/start good-code" }, deps)).toContain("Linked to SanRemes");
  });
});

interface FakeReply { status: number; body: Record<string, unknown> }

function hostHarness(fetchImpl: TelegramHostDeps["fetchFn"]) {
  const vaultState: { token: string | null; secret: string | null } = { token: null, secret: null };
  const sockets: Array<{ url: string; sent: string[]; emit(type: string, data?: unknown): void }> = [];
  const host = createTelegramHost({
    dataDir: mkdtempSync(join(tmpdir(), "sanremes-telegram-")),
    vault: {
      telegramToken: () => vaultState.token,
      setTelegramToken: (token) => { vaultState.token = token; },
      telegramDeviceSecret: () => vaultState.secret,
      setTelegramDeviceSecret: (secret) => { vaultState.secret = secret; },
    },
    companies: () => [{ name: "Acme", status: "active", goal: "Ship it" }],
    bots: () => [{ name: "Chief", busy: true }],
    needs: () => [{ kind: "question", text: "Approve the plan?" }],
    pausedAll: () => false,
    setPausedAll: () => {},
    ask: async () => "Sent to Chief.",
    fetchFn: fetchImpl,
    socketFn: (url) => {
      const listeners = new Map<string, Array<(event: { data?: unknown }) => void>>();
      const record = {
        url, sent: [] as string[],
        emit(type: string, data?: unknown) { for (const listener of listeners.get(type) ?? []) listener({ data }); },
      };
      sockets.push(record);
      const socket: RelaySocket = {
        send: (data) => record.sent.push(data),
        close: () => record.emit("close"),
        addEventListener: (type, listener) => { listeners.set(type, [...(listeners.get(type) ?? []), listener]); },
      };
      return socket;
    },
  });
  const call = async (method: string, path: string, body?: unknown): Promise<FakeReply> => {
    let reply: FakeReply = { status: 0, body: {} };
    const res = { setHeader: () => {}, headersSent: false, writableEnded: false } as never;
    await host.routes({
      req: { headers: { "content-type": "application/json" } } as never,
      res,
      url: new URL(`http://localhost${path}`),
      path,
      method,
      auth: { kind: "loopback", scopes: ["admin", "client"] } as never,
      json: ((_res: unknown, status: number, payload: Record<string, unknown>) => { reply = { status, body: payload }; }) as never,
      readBody: (async () => body ?? null) as never,
    });
    return reply;
  };
  return { host, call, vaultState, sockets };
}

describe("routes", () => {
  it("relay enable registers, returns a deep link, and status never carries secrets", async () => {
    const seen: Array<{ url: string; body: string }> = [];
    const { host, call, vaultState, sockets } = hostHarness(async (url, init) => {
      seen.push({ url, body: init?.body ?? "" });
      return { ok: true, status: 200, json: async () => ({ ok: true, botUsername: "SanRemesBot", expiresAt: Date.now() + 180_000 }) };
    });
    const enabled = await call("POST", "/api/telegram/enable", {});
    expect(enabled.status).toBe(200);
    expect(String(enabled.body.deepLink)).toMatch(/^https:\/\/t\.me\/SanRemesBot\?start=[A-Za-z0-9_-]+$/u);
    expect(seen[0]?.url).toContain("/v1/devices/register");
    expect(vaultState.secret).toBeTruthy();
    expect(sockets[0]?.url).toContain("/v1/device");

    const status = await call("GET", "/api/telegram/status");
    expect(status.body).toMatchObject({ enabled: true, mode: "relay", tokenConfigured: false, botUsername: "SanRemesBot", linked: false });
    expect(JSON.stringify(status.body)).not.toContain(vaultState.secret);
    await host.stop();
  });

  it("advanced token save validates via getMe and status never returns the token", async () => {
    const { host, call, vaultState } = hostHarness(async (url) => {
      if (url.includes("/getUpdates")) {
        await new Promise((resolve) => setTimeout(resolve, 25));
        return { ok: true, status: 200, json: async () => ({ ok: true, result: [] }) };
      }
      expect(url).toContain("/getMe");
      return { ok: true, status: 200, json: async () => ({ ok: true, result: { id: 1, username: "MyOwnBot", first_name: "Mine" } }) };
    });
    const bad = await call("POST", "/api/telegram/token", { token: "not-a-token" });
    expect(bad.status).toBe(400);
    const saved = await call("POST", "/api/telegram/token", { token: FAKE_TOKEN });
    expect(saved.status).toBe(200);
    expect(vaultState.token).toBe(FAKE_TOKEN);
    expect(saved.body).toMatchObject({ enabled: true, mode: "advanced", tokenConfigured: true, botUsername: "MyOwnBot" });
    expect(JSON.stringify(saved.body)).not.toContain(FAKE_TOKEN);
    const pair = await call("POST", "/api/telegram/pair", {});
    expect(String(pair.body.deepLink)).toContain("https://t.me/MyOwnBot?start=");
    await host.stop();
  });

  it("rejects a token Telegram refuses, without saving it", async () => {
    const { host, call, vaultState } = hostHarness(async () => ({
      ok: false, status: 401, json: async () => ({ ok: false, error_code: 401, description: "Unauthorized" }),
    }));
    const reply = await call("POST", "/api/telegram/token", { token: FAKE_TOKEN });
    expect(reply.status).toBe(400);
    expect(vaultState.token).toBeNull();
    await host.stop();
  });
});
