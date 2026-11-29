// A bot's goals: what the person asked it to work towards, kept per bot.
export type GoalStatus = "active" | "done" | "paused";

export interface Goal {
  id: string;
  title: string;
  description?: string;
  status: GoalStatus;
  createdAt: number;
  updatedAt: number;
}
