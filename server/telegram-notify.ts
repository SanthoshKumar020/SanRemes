// telegram-notify: Telegram lifecycle notifications for the main agent — a turn
// starts, completes with a bounded final answer, or fails. Delivery goes
// through the existing custom.telegram connector helper (telegram.py), so the
// bot token stays in the Vault/connector config and this module never sees it.
// The Telegram Dashboard value is folded in as the pinned option: one status
// message, edited as the turn moves, instead of a message per event.
// Notifications are best-effort and never block a turn: every failure is
// recorded on the status and the call still resolves.
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

/** Telegram refuses a message longer than this; the final answer is bounded well under it. */
export const TELEGRAM_MESSAGE_MAX_CHARS = 4096;
export const TELEGRAM_NOTIFY_TEXT_MAX_CHARS = 4000;

export type TelegramNotifyKind = "turn-start" | "turn-done" | "turn-failed";

export interface TelegramSendResult {
  messageId: number;
}

export interface TelegramSender {
  send(chatId: string, text: string): Promise<TelegramSendResult | null>;
  edit?(chatId: string, messageId: number, text: string): Promise<boolean>;
  pin?(chatId: string, messageId: number): Promise<boolean>;
}

export interface TelegramDelivery {
  kind: TelegramNotifyKind;
  messageId: number | null;
  sentAt: number;
  edited: boolean;
}

export interface TelegramNotifyStatus {
  configured: boolean;
  chatId: string | null;
  pinned: boolean;
  pinnedMessageId: number | null;
  sent: number;
  failed: number;
  lastDelivery: TelegramDelivery | null;
  lastError: string | null;
}

export interface TelegramNotifierOptions {
  chatId: string;
  sender: TelegramSender;
  /** One pinned status message, edited as the turn moves, instead of a message per event. */
  pinned?: boolean;
  now?: () => number;
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** The turn-start line: bot name plus the first words of what it was asked. */
export function formatTurnStart(botName: string, prompt: string): string {
  const asked = oneLine(prompt);
  return `${botName} started working${asked ? `: ${truncate(asked, 200)}` : "."}`;
}

/** The completion line: bot name plus the final answer, bounded for Telegram. */
export function formatTurnDone(botName: string, answer: string): string {
  const body = oneLine(answer);
  return truncate(`${botName} finished${body ? `: ${body}` : "."}`, TELEGRAM_NOTIFY_TEXT_MAX_CHARS);
}

/** The failure line: bot name plus the plain-words reason, never a stack trace. */
export function formatTurnFailed(botName: string, reason: string): string {
  const why = oneLine(reason) || "the turn stopped without an answer";
  return truncate(`${botName} stopped: ${why}`, TELEGRAM_NOTIFY_TEXT_MAX_CHARS);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function messageIdOf(parsed: unknown): number | null {
  if (!isRecord(parsed)) return null;
  const result = parsed.result;
  if (!isRecord(result)) return null;
  return typeof result.message_id === "number" ? result.message_id : null;
}

const execFileAsync = promisify(execFile);

async function runHelper(script: string, args: string[]): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync("python3", [script, ...args], { timeout: 30_000 });
    return messageIdOf(JSON.parse(stdout));
  } catch {
    return null;
  }
}

/** Where the connector helper lives when the caller does not say otherwise. */
export function defaultTelegramScriptPath(home: string = homedir()): string {
  return join(home, "workspace", "custom-connectors", "custom.telegram", "bin", "telegram.py");
}

/**
 * A sender that shells out to the existing connector helper. The token is
 * placed in the Bot API URL by the connector's own surrogate mechanism; this
 * module passes only chat ids and message text. Any failure yields null.
 */
export function createConnectorTelegramSender(scriptPath: string = defaultTelegramScriptPath()): TelegramSender {
  return {
    send: (chatId, text) => runHelper(scriptPath, ["send-message", chatId, text]).then((id) => (id === null ? null : { messageId: id })),
    edit: async (chatId, messageId, text) => {
      try {
        const { stdout } = await execFileAsync("python3", [scriptPath, "edit-message", chatId, String(messageId), text], { timeout: 30_000 });
        return messageIdOf(JSON.parse(stdout)) !== null;
      } catch {
        return false;
      }
    },
    pin: async (chatId, messageId) => {
      try {
        const { stdout } = await execFileAsync("python3", [scriptPath, "pin-message", chatId, String(messageId)], { timeout: 30_000 });
        return messageIdOf(JSON.parse(stdout)) !== null;
      } catch {
        return false;
      }
    },
  };
}

export interface TelegramNotifier {
  notifyTurnStart(botName: string, prompt: string): Promise<TelegramDelivery>;
  notifyTurnDone(botName: string, answer: string): Promise<TelegramDelivery>;
  notifyTurnFailed(botName: string, reason: string): Promise<TelegramDelivery>;
  status(): TelegramNotifyStatus;
}

/** A notifier for one chat. Pass an empty chat id and every call reports not-configured instead of sending. */
export function createTelegramNotifier(options: TelegramNotifierOptions): TelegramNotifier {
  const chatId = options.chatId.trim();
  const now = options.now ?? Date.now;
  const pinned = options.pinned === true;
  let pinnedMessageId: number | null = null;
  let sent = 0;
  let failed = 0;
  let lastDelivery: TelegramDelivery | null = null;
  let lastError: string | null = null;

  async function deliver(kind: TelegramNotifyKind, text: string): Promise<TelegramDelivery> {
    const at = now();
    if (!chatId) {
      failed += 1;
      lastError = "no Telegram chat is configured";
      const delivery: TelegramDelivery = { kind, messageId: null, sentAt: at, edited: false };
      lastDelivery = delivery;
      return delivery;
    }
    try {
      if (pinned && pinnedMessageId !== null && options.sender.edit) {
        const edited = await options.sender.edit(chatId, pinnedMessageId, text);
        if (edited) {
          sent += 1;
          const delivery: TelegramDelivery = { kind, messageId: pinnedMessageId, sentAt: at, edited: true };
          lastDelivery = delivery;
          return delivery;
        }
      }
      const result = await options.sender.send(chatId, text);
      if (result === null) throw new Error("the Telegram connector did not accept the message");
      if (pinned && pinnedMessageId === null) {
        pinnedMessageId = result.messageId;
        if (options.sender.pin) await options.sender.pin(chatId, result.messageId).catch(() => undefined);
      }
      sent += 1;
      const delivery: TelegramDelivery = { kind, messageId: result.messageId, sentAt: at, edited: false };
      lastDelivery = delivery;
      return delivery;
    } catch (error) {
      failed += 1;
      lastError = error instanceof Error ? error.message : "the Telegram send failed";
      const delivery: TelegramDelivery = { kind, messageId: null, sentAt: at, edited: false };
      lastDelivery = delivery;
      return delivery;
    }
  }

  return {
    notifyTurnStart: (botName, prompt) => deliver("turn-start", formatTurnStart(botName, prompt)),
    notifyTurnDone: (botName, answer) => deliver("turn-done", formatTurnDone(botName, answer)),
    notifyTurnFailed: (botName, reason) => deliver("turn-failed", formatTurnFailed(botName, reason)),
    status: () => ({ configured: chatId.length > 0, chatId: chatId || null, pinned, pinnedMessageId, sent, failed, lastDelivery, lastError }),
  };
}
