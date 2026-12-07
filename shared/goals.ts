// A bot's goals: what the person asked it to work towards, kept per bot.
// A goal with a threadId is a sustained goal: the objective of one
// conversation, kept alive across turns until it is completed with a recap.
export type GoalStatus = "active" | "done" | "paused";

export interface Goal {
  id: string;
  title: string;
  description?: string;
  status: GoalStatus;
  createdAt: number;
  updatedAt: number;
  /** The conversation this goal belongs to; absent for a plain tracked goal. */
  threadId?: string;
  /** The goal run that set this sustained goal; absent for a plain tracked goal. */
  runId?: string;
  /** What honestly happened, written when the goal is completed. */
  recap?: string;
}
