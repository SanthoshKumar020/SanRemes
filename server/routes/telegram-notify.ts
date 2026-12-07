// GET /api/telegram-notify/status reports whether Telegram notifications are
// configured, whether the pinned status message is on, and the last delivery.
// Read-only: nothing here sends a message; turns notify through
// server/telegram-notify.ts, not through HTTP.
import { createConnectorTelegramSender, createTelegramNotifier, type TelegramNotifier } from "../telegram-notify.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface TelegramNotifyRouteDeps {
  notifier?: TelegramNotifier;
}

export function createTelegramNotifyRoutes(deps: TelegramNotifyRouteDeps = {}): RouteHandler {
  const notifier = deps.notifier ?? createTelegramNotifier({
    chatId: process.env.SANREMES_TELEGRAM_CHAT_ID ?? "",
    sender: createConnectorTelegramSender(),
  });
  return async ({ res, path, method, json }) => {
    if (path !== "/api/telegram-notify/status") return PASS;
    if (method !== "GET") return json(res, 405, { error: "Use GET." });
    return json(res, 200, notifier.status());
  };
}
