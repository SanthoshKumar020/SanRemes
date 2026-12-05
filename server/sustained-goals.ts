// A thread's sustained goal: the objective of one conversation, kept active across turns until it is marked complete.
import type { Goal } from "../shared/goals.ts";
import { GoalsStore } from "./goals/store.ts";

const goalsStore = new GoalsStore();

type Store = Pick<GoalsStore, "activeForThread" | "complete" | "create" | "list">;

const DEFAULT_RECAP: Record<string, string> = {
  completed: "Completed.",
  "needs-input": "Stopped to ask the person.",
  blocked: "Blocked.",
  "limit-reached": "Ran out of turns.",
  paused: "Paused.",
  stopped: "Stopped by you.",
  failed: "Failed.",
};

/** The thread's active sustained goal, if one is registered. */
export function sustainedGoalForThread(
  botId: string,
  threadId: string,
  store: Store = goalsStore,
): Goal | undefined {
  return store.activeForThread(botId, threadId);
}

/** Registers a run's objective as the thread's sustained goal. */
export function registerSustainedGoal(
  botId: string,
  threadId: string,
  title: string,
  runId: string,
  store: Store = goalsStore,
): Goal | undefined {
  const existing = store.activeForThread(botId, threadId);
  if (existing) {
    if (existing.runId === runId) return existing;
    store.complete(botId, existing.id, "Superseded by a new goal.");
  }
  return store.create(botId, { title, threadId, runId });
}

/** Closes the sustained goal a run set, with the run's outcome as its recap. */
export function closeSustainedGoal(
  botId: string,
  threadId: string,
  runId: string,
  status: string,
  detail: string,
  store: Store = goalsStore,
): Goal | undefined {
  const active = store.activeForThread(botId, threadId);
  if (!active || active.runId !== runId) return undefined;
  const recap = detail.trim() || DEFAULT_RECAP[status] || "Ended.";
  return store.complete(botId, active.id, recap);
}
