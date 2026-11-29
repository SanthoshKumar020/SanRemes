import { useEffect, useState } from "react";

import { api, type Bot } from "@/state/store";
import type { Goal } from "../../shared/goals.ts";

export interface SharedGoal {
  botId: string;
  botName: string;
  goal: Goal;
}

function isGoal(value: unknown): value is Goal {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.title === "string" &&
    (record.status === "active" || record.status === "done" || record.status === "paused") &&
    typeof record.createdAt === "number" &&
    typeof record.updatedAt === "number"
  );
}

/** One bot's goals from the goals store, or an empty list when the server has none or cannot be reached. */
export async function loadBotGoals(botId: string): Promise<Goal[]> {
  try {
    const data = await api<{ goals?: unknown }>(`/api/bots/${encodeURIComponent(botId)}/goals`);
    return Array.isArray(data?.goals) ? data.goals.filter(isGoal) : [];
  } catch {
    return [];
  }
}

const MAX_BOTS = 10;

/** Every visible bot's goals, newest first, for the Home goals section. */
export function useSharedGoals(bots: readonly Bot[]): { goals: SharedGoal[]; loading: boolean } {
  const [goals, setGoals] = useState<SharedGoal[]>([]);
  const [loading, setLoading] = useState(false);
  const key = bots.map((bot) => bot.id).join(",");
  useEffect(() => {
    const visible = bots.filter((bot) => !bot.hidden).slice(0, MAX_BOTS);
    if (visible.length === 0) {
      setGoals([]);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    void Promise.all(
      visible.map(async (bot) => ({ bot, goals: await loadBotGoals(bot.id) })),
    ).then((results) => {
      if (!alive) return;
      setGoals(
        results
          .flatMap(({ bot, goals: found }) => found.map((goal) => ({ botId: bot.id, botName: bot.name, goal })))
          .sort((a, b) => b.goal.updatedAt - a.goal.updatedAt),
      );
      setLoading(false);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { goals, loading };
}
