import type { InboxRow } from "../../shared/inbox.ts";

/** Work parked on a question for the person, as the coordinator lists it. */
export interface HeldWork {
  id: string;
  botId: string;
  threadId: string;
  question?: string;
  /** Set when its requester decides it: it waits on no person then. */
  decide?: unknown;
  createdAt: number;
}

/** Parked work as inbox rows, newest first. A held row has no card — opening it opens the conversation where the
 * question waits. It leaves the inbox when the work resumes; it is never dismissed, because the work still waits. */
export function heldInboxRows(
  parked: readonly HeldWork[],
  lookup: (botId: string, threadId: string) => { botName: string; title: string } | undefined,
): InboxRow[] {
  const rows: InboxRow[] = [];
  for (const work of parked) {
    if (!work.question || work.decide) continue;
    const found = lookup(work.botId, work.threadId);
    if (!found) continue;
    rows.push({
      id: `held:${work.id}`,
      kind: "ask",
      tab: "needs-you",
      from: { name: found.botName, botId: work.botId },
      origin: { botId: work.botId, threadId: work.threadId, title: found.title },
      text: work.question,
      at: work.createdAt,
      unread: true,
    });
  }
  return rows.sort((a, b) => b.at - a.at);
}
