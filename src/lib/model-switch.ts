// Switch the model of a thread mid-task, through POST /api/bots/:botId/tasks/:threadId/switch-model.
// The server answers whether the running turn took the new model ("live") or keeps it for the next turn.
import { api, type ModelSelection } from "@/state/store";

export interface ModelSwitchResult {
  applied: "live" | "next-turn";
  selection: ModelSelection;
  effortDropped: boolean;
}

export async function switchThreadModel(botId: string, threadId: string, modelSelection: ModelSelection): Promise<ModelSwitchResult> {
  return api<ModelSwitchResult>(`/api/bots/${botId}/tasks/${threadId}/switch-model`, {
    method: "POST",
    body: JSON.stringify({ modelSelection }),
  });
}
