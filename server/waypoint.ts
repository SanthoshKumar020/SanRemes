// Waypoint: who waits on what, with reminders. A turn parked on an answer is a waypoint:
// the bot waits on the person, and past the reminder window the wait is overdue and worth
// a nudge instead of sitting quietly. Built from the same live work /api/running already
// gathers, so it never disagrees with it.
import type { Waypoint } from "../shared/waypoints.ts";
import type { RunningTasksDeps } from "./running-tasks.ts";

/** A wait becomes overdue after this long with no answer. */
export const WAYPOINT_REMIND_AFTER_MS = 30 * 60_000;

export function collectWaypoints(deps: Pick<RunningTasksDeps, "turns" | "botName" | "threadTitle">, now: number = Date.now()): Waypoint[] {
  const waypoints: Waypoint[] = [];
  for (const turn of deps.turns()) {
    if (turn.status !== "waiting" && turn.status !== "needs_input") continue;
    const since = turn.startedAt ?? turn.createdAt;
    const title = deps.threadTitle(turn.botId, turn.threadId) ?? turn.text ?? "Working";
    const cleaned = title.replace(/\s+/g, " ").trim() || "Working";
    waypoints.push({
      id: `waypoint:${turn.threadId}`,
      botId: turn.botId,
      botName: deps.botName(turn.botId),
      waitingOn: "you",
      what: cleaned.length > 80 ? `${cleaned.slice(0, 79)}…` : cleaned,
      since,
      remindAt: since + WAYPOINT_REMIND_AFTER_MS,
      overdue: now >= since + WAYPOINT_REMIND_AFTER_MS,
      threadId: turn.threadId,
    });
  }
  waypoints.sort((a, b) => a.since - b.since || a.id.localeCompare(b.id));
  return waypoints;
}
