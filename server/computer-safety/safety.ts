// The audit row for taking host control of a team computer. Taking control
// is a persistent grant — while the person holds it, the bot's hands are
// refused — so the take belongs in the admin activity log, where a later
// reader can see who held which computer and when. The row carries the
// computer's id and the new state only: never the control lease id, which is
// an opaque credential and is absent from every snapshot and response.
import type { AdminActionRow } from "../admin-activity.ts";

/** The row a host-control take writes, without the timestamp or actor. */
export function hostControlGrantedRow(computerId: string): Omit<AdminActionRow, "at" | "actor"> {
  return {
    category: "config",
    action: "computer.hostControl.take",
    target: { kind: "team-computer", id: computerId },
    changed: ["control"],
    after: { control: "held" },
  };
}
