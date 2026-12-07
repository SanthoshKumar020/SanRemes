// One thread's access mode (Full / Restricted), read from its wire task and
// written through PATCH /api/bots/:id/tasks/:threadId. Unlike the turn mode,
// the access mode is stored on the task record, so it survives a restart.
import { useCallback, useEffect, useState } from "react";

import { api } from "@/state/store";

export type TopicAccessMode = "restricted" | "full";

export const TOPIC_ACCESS_MODES: readonly TopicAccessMode[] = ["full", "restricted"];

export function isTopicAccessMode(value: unknown): value is TopicAccessMode {
  return value === "full" || value === "restricted";
}

/** The i18n key for a mode's menu label. */
export function topicAccessLabelKey(mode: TopicAccessMode): "chat.topicAccess.restricted" | "chat.topicAccess.full" {
  return mode === "restricted" ? "chat.topicAccess.restricted" : "chat.topicAccess.full";
}

export async function setTopicAccess(botId: string, threadId: string, mode: TopicAccessMode): Promise<TopicAccessMode> {
  const result = await api<{ task?: { accessMode?: unknown } }>(`/api/bots/${botId}/tasks/${threadId}`, { method: "PATCH", body: JSON.stringify({ accessMode: mode }) });
  return isTopicAccessMode(result.task?.accessMode) ? result.task.accessMode : mode;
}

/** This thread's mode: follows the task record, and refreshes after a set. */
export function useTopicAccess(botId: string | undefined, threadId: string | undefined, taskMode: TopicAccessMode | undefined): { mode: TopicAccessMode; setMode(mode: TopicAccessMode): Promise<void> } {
  const [mode, setModeState] = useState<TopicAccessMode>(taskMode ?? "full");
  useEffect(() => { setModeState(taskMode ?? "full"); }, [taskMode, threadId]);
  const setMode = useCallback(async (next: TopicAccessMode) => {
    if (!botId || !threadId) return;
    setModeState(await setTopicAccess(botId, threadId, next));
  }, [botId, threadId]);
  return { mode, setMode };
}
