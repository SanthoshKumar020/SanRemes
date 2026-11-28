// Stalled turns, resumed: what the watchdog stopped, and the prompt that
// starts it again. GET lists the stalled turns; POST .../resume returns the
// resume prompt and clears the record; POST .../dismiss drops it. The prompt
// is sent as a new user message in the same thread — the fresh turn reads
// the whole transcript, so it continues the stalled turn instead of
// starting over.
import { dismissStalledTurn, listStalledTurns, resumePrompt, takeStalledTurn } from "../turn-resume/resume.ts";
import { PASS, type RouteHandler } from "./table.ts";

export const STALLED_TURNS_PATH = "/api/turns/stalled";

export interface TurnResumeRouteDeps {
  dataDir: string;
}

export function createTurnResumeRoutes(deps: TurnResumeRouteDeps): RouteHandler {
  const { dataDir } = deps;
  return async ({ res, path, method, json }) => {
    if (path === STALLED_TURNS_PATH && method === "GET") {
      return json(res, 200, { stalled: listStalledTurns(dataDir) });
    }
    const parts = path.split("/");
    if (parts.length !== 6 || parts[1] !== "api" || parts[2] !== "turns" || parts[3] !== "stalled") return PASS;
    const action = parts[5];
    if (action !== "resume" && action !== "dismiss") return PASS;
    if (method !== "POST") return PASS;
    let threadId: string;
    try {
      threadId = decodeURIComponent(parts[4]!);
    } catch {
      return json(res, 400, { error: "Invalid thread id." });
    }
    if (!threadId) return json(res, 400, { error: "Thread id is required." });
    if (action === "resume") {
      const stalled = takeStalledTurn(dataDir, threadId);
      if (!stalled) return json(res, 404, { error: "No stalled turn for this thread." });
      return json(res, 200, { prompt: resumePrompt(stalled), stalled });
    }
    if (!dismissStalledTurn(dataDir, threadId)) return json(res, 404, { error: "No stalled turn for this thread." });
    return json(res, 200, { ok: true });
  };
}
