import { useCallback, useState } from "react";

import { useSharedGoals, type SharedGoal } from "./clarity-goals.ts";
import { api, useStore, type Bot } from "@/state/store";

/** The thread's active sustained goal among the loaded goals, if one is registered. */
export function findActiveSustainedGoal(goals: readonly SharedGoal[], threadId: string): SharedGoal | undefined {
  return goals.find((entry) => entry.goal.status === "active" && entry.goal.threadId === threadId);
}

/** Marks a sustained goal done with an honest recap; false when the server refuses. */
export async function completeSustainedGoal(botId: string, goalId: string): Promise<boolean> {
  try {
    await api(`/api/bots/${encodeURIComponent(botId)}/goals/${encodeURIComponent(goalId)}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "done", recap: "Closed by you." }),
    });
    return true;
  } catch {
    return false;
  }
}

/** The thread's active sustained goal for the banner, with its Complete action. */
export function useSustainedGoal(threadId: string): {
  entry: SharedGoal | undefined;
  completing: boolean;
  failed: boolean;
  complete: () => Promise<void>;
} {
  const { state } = useStore();
  const bots = state.bots as readonly Bot[];
  const { goals } = useSharedGoals(bots);
  const [closedId, setClosedId] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const found = findActiveSustainedGoal(goals, threadId);
  const entry = found && found.goal.id !== closedId ? found : undefined;
  const complete = useCallback(async () => {
    if (!entry || completing) return;
    setCompleting(true);
    setFailed(false);
    const ok = await completeSustainedGoal(entry.botId, entry.goal.id);
    setCompleting(false);
    if (ok) setClosedId(entry.goal.id);
    else setFailed(true);
  }, [entry, completing]);
  return { entry, completing, failed, complete };
}
