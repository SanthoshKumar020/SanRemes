import type { Bot, Message } from "@/state/store";

export const HANDOFF_CONTEXT_CHARS = 200;

export interface RoomHandoff {
  id: string;
  toBotId: string;
  toName: string;
  note: string;
  context: string;
  at: number;
  state: "waiting" | "accepted";
}

/** The text a room handoff sends: the recipient, the note, and the message it carries on from. */
export function buildRoomHandoffText(input: { recipientName: string; note: string; context: string }): string {
  const context = input.context.trim().slice(0, HANDOFF_CONTEXT_CHARS);
  const lines = [`@${input.recipientName}`, `Handoff: ${input.note.trim()}`];
  if (context) lines.push(`From: "${context}"`);
  return lines.join("\n");
}

const HANDOFF_LINE = /^@(.+)\nHandoff: ([\s\S]*)$/u;

/** The handoffs in a room thread, read off the messages that sent them. A handoff waits until the bot it
 * names replies later in the same thread: that reply is the acceptance, and the work continues here. */
export function handoffQueue(
  messages: readonly Pick<Message, "id" | "role" | "text" | "at" | "from">[],
  members: readonly Pick<Bot, "id" | "name">[],
): RoomHandoff[] {
  const out: RoomHandoff[] = [];
  messages.forEach((message, index) => {
    if (message.role !== "user") return;
    const match = HANDOFF_LINE.exec(message.text ?? "");
    if (!match) return;
    const recipient = members.find((member) => member.name.toLowerCase() === match[1]!.trim().toLowerCase());
    if (!recipient) return;
    const rest = match[2]!;
    const contextMatch = /\nFrom: "([\s\S]*)"$/u.exec(rest);
    const note = (contextMatch ? rest.slice(0, contextMatch.index) : rest).trim();
    const accepted = messages.slice(index + 1).some((later) => later.role === "bot" && later.from?.botId === recipient.id);
    out.push({
      id: message.id,
      toBotId: recipient.id,
      toName: recipient.name,
      note,
      context: contextMatch?.[1] ?? "",
      at: message.at,
      state: accepted ? "accepted" : "waiting",
    });
  });
  return out;
}
