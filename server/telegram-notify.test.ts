import { describe, expect, it } from "vitest";
import {
  createTelegramNotifier,
  defaultTelegramScriptPath,
  formatTurnDone,
  formatTurnFailed,
  formatTurnStart,
  TELEGRAM_NOTIFY_TEXT_MAX_CHARS,
  type TelegramSender,
} from "./telegram-notify.ts";

function fakeSender(): TelegramSender & { sent: { chatId: string; text: string }[]; edited: { chatId: string; id: number; text: string }[]; pinned: { chatId: string; id: number }[]; failNext: boolean } {
  const sender = {
    sent: [] as { chatId: string; text: string }[],
    edited: [] as { chatId: string; id: number; text: string }[],
    pinned: [] as { chatId: string; id: number }[],
    failNext: false,
    async send(chatId: string, text: string) {
      if (sender.failNext) {
        sender.failNext = false;
        return null;
      }
      sender.sent.push({ chatId, text });
      return { messageId: 100 + sender.sent.length };
    },
    async edit(chatId: string, messageId: number, text: string) {
      sender.edited.push({ chatId, id: messageId, text });
      return true;
    },
    async pin(chatId: string, messageId: number) {
      sender.pinned.push({ chatId, id: messageId });
      return true;
    },
  };
  return sender;
}

describe("telegram-notify formatting", () => {
  it("names the bot and the ask on start", () => {
    expect(formatTurnStart("Muse", "Fix the login redirect")).toContain("Muse started working: Fix the login redirect");
  });

  it("bounds the final answer under the Telegram limit", () => {
    const done = formatTurnDone("Muse", "x".repeat(9000));
    expect(done.length).toBeLessThanOrEqual(TELEGRAM_NOTIFY_TEXT_MAX_CHARS);
    expect(done.endsWith("…")).toBe(true);
  });

  it("states the failure reason in plain words", () => {
    expect(formatTurnFailed("Muse", "the engine timed out")).toBe("Muse stopped: the engine timed out");
  });
});

describe("createTelegramNotifier", () => {
  it("sends one message per event when unpinned", async () => {
    const sender = fakeSender();
    const notify = createTelegramNotifier({ chatId: "123", sender });
    await notify.notifyTurnStart("Muse", "hello");
    await notify.notifyTurnDone("Muse", "done");
    expect(sender.sent).toHaveLength(2);
    expect(sender.sent[0]?.chatId).toBe("123");
    expect(notify.status().sent).toBe(2);
  });

  it("edits one pinned message instead of sending per event", async () => {
    const sender = fakeSender();
    const notify = createTelegramNotifier({ chatId: "123", sender, pinned: true });
    const first = await notify.notifyTurnStart("Muse", "hello");
    const second = await notify.notifyTurnDone("Muse", "done");
    expect(sender.sent).toHaveLength(1);
    expect(sender.edited).toHaveLength(1);
    expect(sender.pinned).toEqual([{ chatId: "123", id: first.messageId }]);
    expect(second.edited).toBe(true);
    expect(second.messageId).toBe(first.messageId);
    expect(notify.status().pinnedMessageId).toBe(first.messageId);
  });

  it("falls back to a fresh send when the edit fails", async () => {
    const sender = fakeSender();
    sender.edit = async () => false;
    const notify = createTelegramNotifier({ chatId: "123", sender, pinned: true });
    await notify.notifyTurnStart("Muse", "hello");
    const done = await notify.notifyTurnDone("Muse", "done");
    expect(done.edited).toBe(false);
    expect(sender.sent).toHaveLength(2);
  });

  it("never throws when the sender fails, and records it", async () => {
    const sender = fakeSender();
    sender.failNext = true;
    const notify = createTelegramNotifier({ chatId: "123", sender });
    const delivery = await notify.notifyTurnFailed("Muse", "boom");
    expect(delivery.messageId).toBeNull();
    expect(notify.status().failed).toBe(1);
    expect(notify.status().lastError).toContain("did not accept");
  });

  it("reports not-configured and sends nothing without a chat id", async () => {
    const sender = fakeSender();
    const notify = createTelegramNotifier({ chatId: "  ", sender });
    await notify.notifyTurnStart("Muse", "hello");
    expect(sender.sent).toHaveLength(0);
    expect(notify.status().configured).toBe(false);
  });

  it("points at the existing connector helper by default", () => {
    expect(defaultTelegramScriptPath("/home/test")).toBe("/home/test/workspace/custom-connectors/custom.telegram/bin/telegram.py");
  });
});
