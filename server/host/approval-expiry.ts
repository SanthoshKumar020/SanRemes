// Approval cards expire: a card left open must not still be approvable hours later, and a restart must not
// leave a stale card that can still be approved. The TTL sweep marks expired cards; the restart cancel marks
// every live approval card, since the turn that asked is gone. Answered cards are never touched.
import { liveCardKind } from "../../shared/live-approval.ts";
import type { OptionCardData } from "../../shared/wire.ts";
import type { Message } from "../store.ts";

/** An approval card lives this long before it reads expired. */
export const APPROVAL_TTL_MS = 10 * 60_000;
/** How often the sweep looks for cards past their TTL. */
export const APPROVAL_EXPIRY_SWEEP_MS = 60_000;

export type ExpiryReason = "ttl" | "restart";

export interface ExpiredCard {
  threadId: string;
  messageId: string;
  botId?: string;
  botName?: string;
  requestId?: string;
  tool?: string;
  summary?: string;
  reason: ExpiryReason;
}

const asExpired = (threadId: string, message: Message, reason: ExpiryReason): ExpiredCard => ({
  threadId,
  messageId: message.id,
  botId: message.from?.botId,
  requestId: message.card!.requestId,
  tool: message.card!.tool,
  summary: message.card!.subtitle,
  reason,
});

/** Cards in one thread past their approval TTL: unanswered, not dismissed, not already expired. */
export function expiredCardsInThread(threadId: string, messages: readonly Message[], now: number): ExpiredCard[] {
  const out: ExpiredCard[] = [];
  for (const message of messages) {
    const card = message.card;
    if (!card?.expiresAt || card.answered || card.dismissed || card.expired || card.expiresAt > now) continue;
    out.push(asExpired(threadId, message, "ttl"));
  }
  return out;
}

/** Live approval cards in one thread: the turn that asked is gone after a restart, so no answer can reach them.
 * Question cards are left alone — a parked question survives a restart by design, and a provider question is
 * refused with "no longer open" when answered, not silently approved. */
export function pendingCardsInThread(threadId: string, messages: readonly Message[]): ExpiredCard[] {
  const out: ExpiredCard[] = [];
  for (const message of messages) {
    const card = message.card;
    if (!card || liveCardKind(card) !== "approval") continue;
    out.push(asExpired(threadId, message, "restart"));
  }
  return out;
}

export interface ApprovalExpiryStore {
  bots: ReadonlyArray<{ threadId?: string; tasks?: ReadonlyArray<{ threadId: string }> }>;
  groups: ReadonlyArray<{ threadId?: string; tasks?: ReadonlyArray<{ threadId: string }> }>;
  bot(id: string): { name?: string } | undefined | null;
  messagesFor(threadId: string): readonly Message[];
  patchMessage(threadId: string, messageId: string, patch: { card: OptionCardData }): void;
}

export interface ApprovalExpiryDeps {
  store: ApprovalExpiryStore;
  record(row: {
    threadId: string; requestId?: string; botId?: string; botName?: string; tool?: string; summary?: string;
    decision: "card-expired"; source: "expiry"; rule: ExpiryReason;
  }): void;
  now?: () => number;
  log?(line: string): void;
}

export function createApprovalExpiry(deps: ApprovalExpiryDeps) {
  const now = deps.now ?? Date.now;
  let timer: ReturnType<typeof setInterval> | null = null;

  const threadIds = (): string[] => {
    const ids = new Set<string>();
    for (const bot of deps.store.bots) {
      if (bot.threadId) ids.add(bot.threadId);
      for (const task of bot.tasks ?? []) ids.add(task.threadId);
    }
    for (const group of deps.store.groups) {
      if (group.threadId) ids.add(group.threadId);
      for (const task of group.tasks ?? []) ids.add(task.threadId);
    }
    return [...ids];
  };

  const expire = (cards: readonly ExpiredCard[]): number => {
    let count = 0;
    for (const card of cards) {
      const message = deps.store.messagesFor(card.threadId).find((candidate) => candidate.id === card.messageId);
      if (!message?.card || message.card.answered || message.card.expired) continue;
      deps.store.patchMessage(card.threadId, card.messageId, { card: { ...message.card, expired: true } });
      const bot = card.botId ? deps.store.bot(card.botId) : undefined;
      deps.record({
        threadId: card.threadId, requestId: card.requestId, botId: card.botId, botName: bot?.name,
        tool: card.tool, summary: card.summary, decision: "card-expired", source: "expiry", rule: card.reason,
      });
      count += 1;
    }
    return count;
  };

  const sweep = (at: number = now()): number => {
    let count = 0;
    for (const threadId of threadIds()) count += expire(expiredCardsInThread(threadId, deps.store.messagesFor(threadId), at));
    if (count) deps.log?.(`approval expiry: ${count} card(s) expired`);
    return count;
  };

  const cancelOnRestart = (): number => {
    let count = 0;
    for (const threadId of threadIds()) count += expire(pendingCardsInThread(threadId, deps.store.messagesFor(threadId)));
    if (count) deps.log?.(`approval expiry: ${count} pending card(s) cancelled on restart`);
    return count;
  };

  return {
    sweep,
    cancelOnRestart,
    start(): void {
      if (timer) return;
      timer = setInterval(() => sweep(), APPROVAL_EXPIRY_SWEEP_MS);
      timer.unref?.();
    },
    stop(): void {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    },
  };
}

export type ApprovalExpiry = ReturnType<typeof createApprovalExpiry>;
