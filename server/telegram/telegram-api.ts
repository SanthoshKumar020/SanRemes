// Telegram Bot API client. Security: the bot token lives only in the request path Telegram requires; it is never
// logged, never put in an error, and no error carries the request URL.
export type TelegramFetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export interface TelegramBotInfo {
  id: number;
  username: string;
  firstName: string;
}

export interface TelegramUpdate {
  updateId: number;
  chatId: number;
  username: string | null;
  text: string;
}

export class TelegramApiError extends Error {
  readonly status: number;
  constructor(status: number, description: string) {
    super(description);
    this.name = "TelegramApiError";
    this.status = status;
  }
}

/** Shape only (BotFather tokens are `<bot id>:<secret>`); getMe is the real check. */
export function looksLikeBotToken(value: unknown): value is string {
  return typeof value === "string" && /^\d{5,}:[A-Za-z0-9_-]{20,}$/u.test(value.trim());
}

interface ApiReply {
  ok?: unknown;
  result?: unknown;
  description?: unknown;
  error_code?: unknown;
}

export class TelegramApi {
  private readonly token: string;
  private readonly fetchFn: TelegramFetch;

  constructor(token: string, fetchFn: TelegramFetch = (url, init) => fetch(url, init)) {
    this.token = token.trim();
    this.fetchFn = fetchFn;
  }

  private async call(method: string, body?: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    let reply: ApiReply;
    try {
      const response = await this.fetchFn(`https://api.telegram.org/bot${this.token}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body ?? {}),
        ...(signal ? { signal } : {}),
      });
      reply = (await response.json().catch(() => ({}))) as ApiReply;
      if (!response.ok || reply.ok !== true) {
        const description = typeof reply.description === "string" && reply.description ? reply.description : `Telegram answered ${response.status}`;
        throw new TelegramApiError(typeof reply.error_code === "number" ? reply.error_code : response.status, description);
      }
    } catch (error) {
      if (error instanceof TelegramApiError) throw error;
      if (error instanceof Error && error.name === "AbortError") throw error;
      // A network error's message can carry the URL (and so the token): never pass it on.
      throw new TelegramApiError(0, "Could not reach Telegram.");
    }
    return reply.result;
  }

  async getMe(signal?: AbortSignal): Promise<TelegramBotInfo> {
    const result = (await this.call("getMe", {}, signal)) as { id?: unknown; username?: unknown; first_name?: unknown };
    if (typeof result?.id !== "number" || typeof result?.username !== "string" || !result.username) {
      throw new TelegramApiError(0, "Telegram did not return a bot username for this token.");
    }
    return { id: result.id, username: result.username, firstName: typeof result.first_name === "string" ? result.first_name : result.username };
  }

  /** Long-poll for text messages only; other update kinds are acknowledged by the offset and dropped. */
  async getUpdates(offset: number, timeoutSeconds: number, signal?: AbortSignal): Promise<{ updates: TelegramUpdate[]; nextOffset: number }> {
    const result = await this.call("getUpdates", { offset, timeout: timeoutSeconds, allowed_updates: ["message"] }, signal);
    const rows = Array.isArray(result) ? result : [];
    const updates: TelegramUpdate[] = [];
    let nextOffset = offset;
    for (const row of rows as Array<Record<string, unknown>>) {
      if (typeof row?.update_id !== "number") continue;
      nextOffset = Math.max(nextOffset, row.update_id + 1);
      const message = row.message as { text?: unknown; chat?: { id?: unknown; username?: unknown }; from?: { username?: unknown } } | undefined;
      if (typeof message?.text !== "string" || typeof message.chat?.id !== "number") continue;
      const username = typeof message.from?.username === "string" ? message.from.username
        : typeof message.chat.username === "string" ? message.chat.username : null;
      updates.push({ updateId: row.update_id, chatId: message.chat.id, username, text: message.text });
    }
    return { updates, nextOffset };
  }

  async sendMessage(chatId: number, text: string, signal?: AbortSignal): Promise<void> {
    // Telegram caps a message at 4096 characters.
    for (let at = 0; at < text.length; at += 4000) {
      await this.call("sendMessage", { chat_id: chatId, text: text.slice(at, at + 4000), disable_web_page_preview: true }, signal);
    }
  }
}
