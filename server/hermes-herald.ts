// hermes-herald: cross-profile agent dispatch. One bot asks another bot to do
// something, and hears back: async dispatch with a completion receipt,
// synchronous multi-turn chat that waits for the reply, and agent-to-agent
// messaging (the Dead Drop value: bots message each other across teams and
// rooms). This is dispatch plus delivery plus receipts, not a new chat system:
// the actual delivery is an injected function, so the existing Company rooms
// and handoff machinery carry the message and this module only records what
// was sent, what came back, and what is still waiting. Local-first: no new
// network transport, no new room, no new thread type.
import { randomUUID } from "node:crypto";

/** A dispatch waits this long for a reply before it times out. */
export const HERALD_SYNC_TIMEOUT_MS = 60_000;
/** A dispatch or message longer than this is refused, not truncated mid-thought. */
export const HERALD_TEXT_MAX_CHARS = 8000;
/** Receipts and messages are bounded; the oldest leave first. */
export const HERALD_LOG_MAX = 500;

export type HeraldMode = "async" | "sync";
export type HeraldReceiptStatus = "queued" | "delivered" | "failed" | "replied" | "timed-out";

export interface HeraldDelivery {
  id: string;
  from: string;
  to: string;
  text: string;
  mode: HeraldMode;
  sentAt: number;
}

export interface HeraldReceipt {
  id: string;
  from: string;
  to: string;
  mode: HeraldMode;
  status: HeraldReceiptStatus;
  sentAt: number;
  settledAt: number | null;
  reply: string | null;
  note: string | null;
}

export interface HeraldAgentMessage {
  id: string;
  fromBotId: string;
  toBotId: string;
  text: string;
  sentAt: number;
  delivered: boolean;
}

export interface HeraldDispatchInput {
  from: string;
  to: string;
  text: string;
  mode?: HeraldMode;
  /** Synchronous dispatch only; defaults to HERALD_SYNC_TIMEOUT_MS. Tests pass a short value. */
  timeoutMs?: number;
}

export interface HeraldDispatchResult {
  receipt: HeraldReceipt;
  reply: string | null;
}

export interface HeraldOptions {
  /** Carries one delivery to its target; the rooms/handoff machinery lives behind this function. */
  deliver: (delivery: HeraldDelivery) => Promise<void>;
  now?: () => number;
}

function isUsable(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export interface Herald {
  dispatch(input: HeraldDispatchInput): Promise<HeraldDispatchResult>;
  sendAgentMessage(fromBotId: string, toBotId: string, text: string): Promise<HeraldAgentMessage>;
  /** The reply a target bot sent back for a waiting dispatch; false when nothing is waiting. */
  resolveReply(deliveryId: string, reply: string): boolean;
  receipt(id: string): HeraldReceipt | null;
  receipts(): HeraldReceipt[];
  messages(): HeraldAgentMessage[];
}

export function createHerald(options: HeraldOptions): Herald {
  const now = options.now ?? Date.now;
  const receipts = new Map<string, HeraldReceipt>();
  const messages: HeraldAgentMessage[] = [];
  const waiting = new Map<string, (reply: string) => void>();

  function remember(receipt: HeraldReceipt): void {
    receipts.set(receipt.id, receipt);
    if (receipts.size > HERALD_LOG_MAX) {
      const oldest = receipts.keys().next().value;
      if (oldest) receipts.delete(oldest);
    }
  }

  function validate(from: string, to: string, text: string): string | null {
    if (!isUsable(from) || !isUsable(to)) return "a dispatch needs a sender and a target";
    if (from.trim() === to.trim()) return "a bot cannot dispatch to itself";
    if (!isUsable(text)) return "a dispatch needs something to say";
    if (text.length > HERALD_TEXT_MAX_CHARS) return "the message is too long to dispatch";
    return null;
  }

  async function dispatch(input: HeraldDispatchInput): Promise<HeraldDispatchResult> {
    const at = now();
    const mode: HeraldMode = input.mode ?? "async";
    const problem = validate(input.from, input.to, input.text);
    if (problem) throw new Error(problem);
    const delivery: HeraldDelivery = { id: randomUUID(), from: input.from.trim(), to: input.to.trim(), text: input.text, mode, sentAt: at };
    const receipt: HeraldReceipt = { id: delivery.id, from: delivery.from, to: delivery.to, mode, status: "queued", sentAt: at, settledAt: null, reply: null, note: null };
    remember(receipt);
    try {
      await options.deliver(delivery);
    } catch (error) {
      receipt.status = "failed";
      receipt.settledAt = now();
      receipt.note = error instanceof Error ? error.message : "delivery failed";
      return { receipt, reply: null };
    }
    receipt.status = "delivered";
    if (mode === "async") return { receipt, reply: null };
    const timeoutMs = input.timeoutMs ?? HERALD_SYNC_TIMEOUT_MS;
    const reply = await new Promise<string | null>((resolve) => {
      const timer = setTimeout(() => {
        waiting.delete(delivery.id);
        resolve(null);
      }, timeoutMs);
      if (typeof timer.unref === "function") timer.unref();
      waiting.set(delivery.id, (text) => {
        clearTimeout(timer);
        resolve(text);
      });
    });
    if (reply === null) {
      receipt.status = "timed-out";
      receipt.settledAt = now();
      receipt.note = "the target did not reply in time";
      return { receipt, reply: null };
    }
    receipt.status = "replied";
    receipt.settledAt = now();
    receipt.reply = reply;
    return { receipt, reply };
  }

  async function sendAgentMessage(fromBotId: string, toBotId: string, text: string): Promise<HeraldAgentMessage> {
    const at = now();
    const problem = validate(fromBotId, toBotId, text);
    if (problem) throw new Error(problem);
    const message: HeraldAgentMessage = { id: randomUUID(), fromBotId: fromBotId.trim(), toBotId: toBotId.trim(), text, sentAt: at, delivered: false };
    const delivery: HeraldDelivery = { id: message.id, from: message.fromBotId, to: message.toBotId, text, mode: "async", sentAt: at };
    try {
      await options.deliver(delivery);
      message.delivered = true;
    } catch {
      message.delivered = false;
    }
    messages.push(message);
    if (messages.length > HERALD_LOG_MAX) messages.shift();
    return message;
  }

  function resolveReply(deliveryId: string, reply: string): boolean {
    const settle = waiting.get(deliveryId);
    if (!settle) return false;
    waiting.delete(deliveryId);
    settle(reply);
    return true;
  }

  return {
    dispatch,
    sendAgentMessage,
    resolveReply,
    receipt: (id) => receipts.get(id) ?? null,
    receipts: () => [...receipts.values()].sort((a, b) => a.sentAt - b.sentAt || a.id.localeCompare(b.id)),
    messages: () => [...messages],
  };
}
