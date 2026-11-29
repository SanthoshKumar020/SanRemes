import type { Bot, Message } from "@/state/store";

export type CompareReplyStatus = "waiting" | "answered";

/** A comparison run's side: the bot's first finished reply after the shared task was sent, if it has answered yet. */
export interface CompareSide {
  bot: Bot;
  reply: { id: string; text: string; at: number } | null;
  status: CompareReplyStatus;
}

export function latestReplyAfter(bot: Pick<Bot, "messages">, sentAt: number): Message | null {
  const replies = (bot.messages ?? []).filter(
    (message) => message.role === "bot" && message.kind === "text" && (message.at ?? 0) > sentAt && (message.text ?? "").trim(),
  );
  return replies.length > 0 ? replies[replies.length - 1]! : null;
}

export function compareSides(bots: readonly Bot[], sentAt: number): CompareSide[] {
  return bots.map((bot) => {
    const reply = latestReplyAfter(bot, sentAt);
    return {
      bot,
      reply: reply ? { id: reply.id, text: reply.text ?? "", at: reply.at ?? 0 } : null,
      status: reply ? "answered" : "waiting",
    };
  });
}

/** Two different bots are needed, and the task cannot be blank. */
export function compareProblem(botAId: string, botBId: string, task: string): "sameBot" | "blankTask" | null {
  if (!task.trim()) return "blankTask";
  if (botAId === botBId) return "sameBot";
  return null;
}
