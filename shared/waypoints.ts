// GET /api/running carries these: one row per piece of work parked on an answer.
import { z } from "zod";

export const waypointSchema = z.object({
  id: z.string(),
  botId: z.string(),
  botName: z.string().nullable(),
  /** Who the work waits on: the person, by name. */
  waitingOn: z.string(),
  what: z.string(),
  since: z.number(),
  /** When the wait becomes overdue and worth a reminder. */
  remindAt: z.number(),
  overdue: z.boolean(),
  threadId: z.string().optional(),
}).strict();
export type Waypoint = z.infer<typeof waypointSchema>;
