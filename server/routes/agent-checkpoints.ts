// GET /api/agent-checkpoints/<runId> lists the durable checkpoints a long run
// persisted at 50% and 80% of its budget. Read-only: runs record progress through
// server/agent-checkpoint.ts, not through HTTP.
import { checkpointsFor } from "../agent-checkpoint.ts";
import { PASS, type RouteHandler } from "./table.ts";

const CHECKPOINTS = /^\/api\/agent-checkpoints\/([\w-]{1,128})$/u;

export function createAgentCheckpointRoutes(): RouteHandler {
  return async ({ res, path, method, json }) => {
    const match = CHECKPOINTS.exec(path);
    if (!match) return PASS;
    if (method !== "GET") return json(res, 405, { error: "Use GET." });
    const runId = match[1]!;
    return json(res, 200, { runId, checkpoints: checkpointsFor(runId) });
  };
}
