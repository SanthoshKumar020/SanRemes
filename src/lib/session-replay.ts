/** A recorded browser step, as the evidence list returns it: the human-readable action, when it
 * happened, whether it finished, and the screenshot the server kept for it. */
export interface ReplayStep {
  step: number;
  at: number;
  action: string;
  ok: boolean;
  imageUrl: string | null;
}

export interface ReplayList {
  steps: ReplayStep[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The evidence list's shape, narrowed: anything else is not a replay. */
export function parseReplaySteps(value: unknown): ReplayStep[] | null {
  if (!isRecord(value) || !Array.isArray(value.steps)) return null;
  const steps: ReplayStep[] = [];
  for (const entry of value.steps) {
    if (!isRecord(entry)) return null;
    if (typeof entry.step !== "number" || typeof entry.at !== "number" || typeof entry.action !== "string") return null;
    if (typeof entry.ok !== "boolean") return null;
    if (entry.imageUrl !== null && typeof entry.imageUrl !== "string") return null;
    steps.push({ step: entry.step, at: entry.at, action: entry.action, ok: entry.ok, imageUrl: entry.imageUrl });
  }
  return steps.sort((a, b) => a.step - b.step);
}

/** The recorded steps of one conversation's browser, oldest first. */
export async function listReplaySteps(
  threadId: string,
  fetchJson: (path: string) => Promise<unknown>,
): Promise<ReplayStep[]> {
  const value = await fetchJson(`/api/threads/${encodeURIComponent(threadId)}/evidence?limit=500`);
  const steps = parseReplaySteps(value);
  if (!steps) throw new Error("The recorded steps came back in a shape this page does not understand.");
  return steps;
}

/** The message that branches a session from a step: the bot re-runs from there, in a new turn. */
export function branchPrompt(step: ReplayStep): string {
  return `Continue from step ${step.step}: ${step.action}`;
}
