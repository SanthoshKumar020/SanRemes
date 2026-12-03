import { STALLED_AFTER_MS } from "./inflight";
import type { RunningTaskRow } from "./running-tasks";

/** One helper at work right now, with how long it has been at it and whether
 * its wait has gone stale. Running rows come first, then waiting ones, each
 * oldest first. */
export interface LiveWorkerRow {
  id: string;
  botId: string;
  botName: string;
  kind: RunningTaskRow["kind"];
  state: RunningTaskRow["state"];
  title: string;
  detail?: string;
  threadId?: string;
  elapsedMs: number;
  stalled: boolean;
}

export function liveWorkerRows(rows: readonly RunningTaskRow[], now: number = Date.now()): LiveWorkerRow[] {
  return rows
    .map((row) => ({
      id: row.id,
      botId: row.botId,
      botName: row.botName ?? row.botId,
      kind: row.kind,
      state: row.state,
      title: row.title,
      ...(row.detail ? { detail: row.detail } : {}),
      ...(row.threadId ? { threadId: row.threadId } : {}),
      elapsedMs: Math.max(0, now - row.startedAt),
      stalled: row.state === "waiting" && now - row.startedAt >= STALLED_AFTER_MS,
    }))
    .sort((a, b) => {
      const rank = (state: RunningTaskRow["state"]) => (state === "running" ? 0 : state === "waiting" ? 1 : 2);
      return rank(a.state) - rank(b.state) || b.elapsedMs - a.elapsedMs;
    });
}
