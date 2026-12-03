import type { Message } from "@/state/store";

/** The person's last word before a message: the nearest user text message before it in the thread. */
export function nearestUserTextBefore(messages: readonly Message[], messageId: string): string | null {
  const at = messages.findIndex((message) => message.id === messageId);
  if (at < 0) return null;
  for (let index = at - 1; index >= 0; index--) {
    const message = messages[index];
    if (message.role === "user" && message.kind === "text" && message.text?.trim()) return message.text;
  }
  return null;
}
