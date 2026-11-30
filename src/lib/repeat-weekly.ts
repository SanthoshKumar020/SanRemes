import { toLocalTimeInput } from "@/lib/routine-calendar";
import type { ShelfEntry } from "@/lib/results-shelf";
import type { RoutineInput } from "@/lib/routines";
import type { Bot } from "@/state/store";

/** The ask behind a bot result: the nearest user message before it in the bot's thread. Group results have
 * no single bot to repeat against, so they return null and get no button. */
export function promptForShelfEntry(entry: ShelfEntry, bots: readonly Bot[]): string | null {
  const bot = bots.find((candidate) => candidate.id === entry.botId && candidate.threadId === entry.threadId);
  const messages = bot?.messages ?? [];
  const at = messages.findIndex((message) => message.id === entry.messageId);
  if (at < 0) return null;
  for (let index = at - 1; index >= 0; index--) {
    const message = messages[index];
    if (message.role === "user" && message.kind === "text" && message.text?.trim()) return message.text;
  }
  return null;
}

/** A weekly routine that re-runs the ask behind a result, on the same weekday and time the result landed,
 * carrying the previous run's report into the next one. Name and prompt stay inside the server's limits. */
export function weeklyRoutineInput(entry: ShelfEntry, prompt: string): RoutineInput {
  return {
    name: entry.title.slice(0, 80),
    prompt: prompt.trim().slice(0, 20_000),
    target: "bot",
    botId: entry.botId,
    enabled: true,
    schedule: { type: "daily", time: toLocalTimeInput(entry.at), weekdays: [new Date(entry.at).getDay()] },
    continuity: true,
    resultsThreadId: entry.threadId,
  };
}
