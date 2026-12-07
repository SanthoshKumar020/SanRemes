import { api } from "@/state/store";
import type { Task, TaskState } from "../../shared/tasks";

export type { Task, TaskState } from "../../shared/tasks";

type Request = <T>(path: string, init?: RequestInit) => Promise<T>;

/** Lists the ticketed-task queue, newest first; `state` narrows to one state. */
export async function fetchTasks(state?: TaskState, request: Request = api): Promise<{ version: number; tasks: Task[] }> {
  const path = state === undefined ? "/api/tasks" : `/api/tasks?state=${encodeURIComponent(state)}`;
  return request<{ version: number; tasks: Task[] }>(path);
}

/** Adds a task to the queue, assigned to one bot and linked to the chat it came from. */
export async function createTask(input: {
  title: string;
  goal?: string;
  assigneeBotId?: string | null;
  sourceThreadId?: string;
  sourceThreadTitle?: string;
  sourceKind?: "bot" | "group";
  sourceOwnerId?: string;
}, request: Request = api): Promise<{ task: Task }> {
  return request<{ task: Task }>("/api/tasks", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** The queued tasks assigned from one chat, newest first. */
export async function tasksAssignedFrom(threadId: string, request: Request = api): Promise<Task[]> {
  const { tasks } = await fetchTasks(undefined, request);
  return tasks.filter((task) => task.sourceThreadId === threadId);
}

export const ASSIGNMENTS_CHANGED = "sanremes:assignments-changed";

/** Checks a queued task out to one bot; refused when the task is not queued. */
export async function claimTask(id: string, botId: string, request: Request = api): Promise<{ task: Task }> {
  return request<{ task: Task }>(`/api/tasks/${encodeURIComponent(id)}/claim`, {
    method: "POST",
    body: JSON.stringify({ botId }),
  });
}

/** Moves a claimed task to running; only the bot holding the lock may start it. */
export async function startTask(id: string, botId: string, request: Request = api): Promise<{ task: Task }> {
  return request<{ task: Task }>(`/api/tasks/${encodeURIComponent(id)}/start`, {
    method: "POST",
    body: JSON.stringify({ botId }),
  });
}

/** Marks a claimed or running task done and records the outcome. */
export async function completeTask(id: string, botId: string, result?: string, request: Request = api): Promise<{ task: Task; version: number }> {
  return request<{ task: Task; version: number }>(`/api/tasks/${encodeURIComponent(id)}/complete`, {
    method: "POST",
    body: JSON.stringify(result === undefined ? { botId } : { botId, result }),
  });
}

/** Marks a claimed or running task failed and records the plain reason. */
export async function failTask(id: string, botId: string, result?: string, request: Request = api): Promise<{ task: Task; version: number }> {
  return request<{ task: Task; version: number }>(`/api/tasks/${encodeURIComponent(id)}/fail`, {
    method: "POST",
    body: JSON.stringify(result === undefined ? { botId } : { botId, result }),
  });
}

/** Puts a failed task back in the queue for another try. */
export async function requeueTask(id: string, request: Request = api): Promise<{ task: Task }> {
  return request<{ task: Task }>(`/api/tasks/${encodeURIComponent(id)}/requeue`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}
