import { formatUsd, hasFiniteCost, sumUsage } from "./usage";
import type { TaskUsage } from "@/state/store";

export interface UsageBotRow {
  botId: string;
  name: string;
  tasks: number;
  turns: number;
  input: number;
  output: number;
  costUsd: number | null;
}

export interface UsageDayRow {
  day: string;
  tasks: number;
  turns: number;
  input: number;
  output: number;
  costUsd: number | null;
}

export interface UsageLatestRun {
  botName: string;
  createdAt: number;
  input: number;
  output: number;
  costUsd: number | null;
  turns: number;
}

export interface UsageSummary {
  tasks: number;
  turns: number;
  input: number;
  output: number;
  /** Input tokens context compression saved across the runs in scope. */
  tokensSaved: number;
  /** Null when no run in scope reported a cost, so the view must say so instead of showing $0. */
  costUsd: number | null;
  /** The most recent run that reported usage, or null when there is none. */
  latest: UsageLatestRun | null;
  perBot: UsageBotRow[];
  perDay: UsageDayRow[];
}

export const USAGE_INSIGHT_DAYS = 14;

export function localDayKey(at: number): string {
  const date = new Date(at);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

type UsageTask = { createdAt: number; usage?: TaskUsage };
type UsageBot = { id: string; name: string; tasks?: UsageTask[] };

/** Totals, per-bot and per-day usage from the runs the app already tracks. Costs appear only where a run reported one. */
export function summarizeUsage(bots: readonly UsageBot[], now = Date.now()): UsageSummary {
  const perBot: UsageBotRow[] = [];
  const days = new Map<string, { tasks: number; usages: TaskUsage[] }>();
  let allUsages: TaskUsage[] = [];
  let taskCount = 0;
  let latest: UsageLatestRun | null = null;
  for (const bot of bots) {
    const tasks = bot.tasks ?? [];
    const usages = tasks.map((task) => task.usage).filter((usage): usage is TaskUsage => usage !== undefined);
    const total = sumUsage(usages);
    taskCount += tasks.length;
    allUsages = allUsages.concat(usages);
    for (const task of tasks) {
      if (task.usage && (latest === null || task.createdAt >= latest.createdAt)) {
        latest = {
          botName: bot.name,
          createdAt: task.createdAt,
          input: task.usage.input,
          output: task.usage.output,
          costUsd: hasFiniteCost(task.usage.costUsd) ? task.usage.costUsd : null,
          turns: task.usage.turns,
        };
      }
    }
    perBot.push({
      botId: bot.id,
      name: bot.name,
      tasks: tasks.length,
      turns: total.turns,
      input: total.input,
      output: total.output,
      costUsd: hasFiniteCost(total.costUsd) ? total.costUsd : null,
    });
    for (const task of tasks) {
      const key = localDayKey(task.createdAt);
      const day = days.get(key) ?? { tasks: 0, usages: [] };
      day.tasks += 1;
      if (task.usage) day.usages.push(task.usage);
      days.set(key, day);
    }
  }
  const total = sumUsage(allUsages);
  const cutoff = localDayKey(now - (USAGE_INSIGHT_DAYS - 1) * 24 * 60 * 60 * 1000);
  const perDay: UsageDayRow[] = [...days.entries()]
    .filter(([day]) => day >= cutoff)
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([day, value]) => {
      const dayTotal = sumUsage(value.usages);
      return {
        day,
        tasks: value.tasks,
        turns: dayTotal.turns,
        input: dayTotal.input,
        output: dayTotal.output,
        costUsd: hasFiniteCost(dayTotal.costUsd) ? dayTotal.costUsd : null,
      };
    });
  perBot.sort((a, b) => (b.input + b.output) - (a.input + a.output) || a.name.localeCompare(b.name));
  return {
    tasks: taskCount,
    turns: total.turns,
    input: total.input,
    output: total.output,
    tokensSaved: total.tokensSaved ?? 0,
    costUsd: hasFiniteCost(total.costUsd) ? total.costUsd : null,
    latest,
    perBot: perBot.filter((row) => row.tasks > 0),
    perDay,
  };
}

/** The cost column: the tracked figure, or the honest "not tracked" line when no run reported one. */
export function costCell(costUsd: number | null): string {
  return costUsd === null ? "" : formatUsd(costUsd);
}
