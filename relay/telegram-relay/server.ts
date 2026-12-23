// Hosted Telegram relay: one bot, many desktops. The bot token comes only from TELEGRAM_BOT_TOKEN in the
// environment and is never logged or returned. Desktops register a device secret (stored hashed) and hold a WSS
// channel; Telegram chats bind to a device with a one-time 3-minute pair code. See README.md to deploy.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

import { WebSocketServer, type WebSocket } from "ws";

import { RateLimiter, RelayCore, RelayStore } from "./core.ts";

const TOKEN = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
const PORT = Number(process.env.PORT ?? 8787);
const DATA_FILE = process.env.RELAY_DATA_FILE?.trim() || null;
let botUsername: string | null = process.env.TELEGRAM_BOT_USERNAME?.trim() || null;

if (!TOKEN) {
  console.error("TELEGRAM_BOT_TOKEN is not set; refusing to start.");
  process.exit(1);
}

async function telegram(method: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
  // The token is in the path Telegram requires; errors are rethrown without the URL.
  let response: Response;
  try {
    response = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error("could not reach Telegram");
  }
  const reply = (await response.json().catch(() => ({}))) as { ok?: unknown; result?: unknown; description?: unknown };
  if (!response.ok || reply.ok !== true) {
    throw new Error(typeof reply.description === "string" ? reply.description : `Telegram answered ${response.status}`);
  }
  return reply.result;
}

const store = new RelayStore({ file: DATA_FILE });
const core = new RelayCore({
  store,
  sendTelegram: async (chatId, text) => {
    for (let at = 0; at < text.length; at += 4000) {
      await telegram("sendMessage", { chat_id: chatId, text: text.slice(at, at + 4000), disable_web_page_preview: true });
    }
  },
});
const registerLimiter = new RateLimiter(30, 60_000);
const sendLimiter = new RateLimiter(60, 60_000);

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 65_536) return null;
    chunks.push(chunk as Buffer);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function bearer(req: IncomingMessage): string {
  const header = req.headers.authorization ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : "";
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://relay");
  const path = url.pathname;
  try {
    if (path === "/health" && req.method === "GET") {
      return json(res, 200, { ok: true, botUsername });
    }
    if (path === "/v1/devices/register" && req.method === "POST") {
      const ip = req.socket.remoteAddress ?? "unknown";
      if (!registerLimiter.allow(`register:${ip}`)) return json(res, 429, { error: "too many registrations; wait a minute" });
      const body = await readJson(req);
      if (!body) return json(res, 400, { error: "send a JSON object" });
      const result = store.register(String(body.deviceId ?? ""), String(body.secret ?? ""), String(body.pairCode ?? ""));
      if (!result.ok) return json(res, result.status, { error: result.error });
      return json(res, 200, { ok: true, botUsername, expiresAt: result.expiresAt });
    }
    const deviceRoute = /^\/v1\/devices\/([A-Za-z0-9_-]{8,128})\/(status|unlink|send|pair\/cancel)$/u.exec(path);
    if (deviceRoute) {
      const [, deviceId, action] = deviceRoute as unknown as [string, string, string];
      if (!store.auth(deviceId, bearer(req))) return json(res, 403, { error: "device secret does not match this device" });
      if (action === "status" && req.method === "GET") {
        const device = store.get(deviceId)!;
        return json(res, 200, { linked: device.chatId !== null, linkedUsername: device.username, online: core.deviceOnline(deviceId) });
      }
      if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
      if (action === "unlink") {
        await core.unlinkDevice(deviceId);
        return json(res, 200, { ok: true });
      }
      if (action === "pair/cancel") {
        store.cancelPair(deviceId);
        return json(res, 200, { ok: true });
      }
      if (action === "send") {
        if (!sendLimiter.allow(`send:${deviceId}`)) return json(res, 429, { error: "too many messages; wait a minute" });
        const body = await readJson(req);
        const text = typeof body?.text === "string" ? body.text : "";
        if (!text) return json(res, 400, { error: "text is required" });
        const sent = await core.onDeviceReply(deviceId, text);
        return json(res, sent ? 200 : 409, sent ? { ok: true } : { error: "no linked chat for this device" });
      }
    }
    return json(res, 404, { error: "not found" });
  } catch (error) {
    console.error("relay request failed:", error instanceof Error ? error.message : "unknown");
    return json(res, 500, { error: "relay error" });
  }
});

const wss = new WebSocketServer({ server, path: "/v1/device" });
wss.on("connection", (socket: WebSocket) => {
  let detach: (() => void) | null = null;
  let deviceId: string | null = null;
  const authTimer = setTimeout(() => socket.close(4401, "auth timeout"), 10_000);
  socket.on("message", (raw) => {
    let frame: Record<string, unknown>;
    try {
      frame = JSON.parse(String(raw)) as Record<string, unknown>;
    } catch {
      return;
    }
    if (!deviceId) {
      if (frame.type !== "auth" || typeof frame.deviceId !== "string" || typeof frame.secret !== "string"
        || !store.auth(frame.deviceId, frame.secret)) {
        socket.close(4403, "device auth failed");
        return;
      }
      clearTimeout(authTimer);
      deviceId = frame.deviceId;
      detach = core.attach(deviceId, (out) => {
        if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(out));
      });
      return;
    }
    if (frame.type === "reply" && typeof frame.text === "string") {
      void core.onDeviceReply(deviceId, frame.text).catch(() => {});
    } else if (frame.type === "ping") {
      socket.send(JSON.stringify({ type: "pong" }));
    }
  });
  socket.on("close", () => {
    clearTimeout(authTimer);
    detach?.();
  });
});

async function poll(): Promise<void> {
  let offset = 0;
  let backoffMs = 1_000;
  for (;;) {
    try {
      const rows = await telegram("getUpdates", { offset, timeout: 25, allowed_updates: ["message"] }) as Array<Record<string, unknown>>;
      backoffMs = 1_000;
      for (const row of rows ?? []) {
        if (typeof row?.update_id === "number") offset = Math.max(offset, row.update_id + 1);
        const message = row?.message as { text?: unknown; chat?: { id?: unknown; username?: unknown }; from?: { username?: unknown } } | undefined;
        if (typeof message?.text !== "string" || typeof message.chat?.id !== "number") continue;
        const username = typeof message.from?.username === "string" ? message.from.username
          : typeof message.chat.username === "string" ? message.chat.username : null;
        await core.onTelegramMessage({ chatId: message.chat.id, username, text: message.text }).catch(() => {});
      }
    } catch (error) {
      console.error("telegram poll failed:", error instanceof Error ? error.message : "unknown");
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
      backoffMs = Math.min(backoffMs * 2, 60_000);
    }
  }
}

const me = await telegram("getMe", {}).catch(() => null) as { username?: unknown } | null;
if (typeof me?.username === "string") botUsername = me.username;
server.listen(PORT, () => console.log(`telegram relay listening on ${PORT} (bot @${botUsername ?? "unknown"})`));
void poll();
