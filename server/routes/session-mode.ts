// GET /api/session-mode?threadId= reads a thread's tool-guard mode; POST
// /api/session-mode { threadId, mode } sets it to "read-only", "plan", "debug" or "normal".
// The guard itself lives in server/readonly-guard.ts; this route only reads and
// writes the person's choice for one session.
import { sessionMode, setSessionMode, type SessionMode } from "../readonly-guard.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function createSessionModeRoutes(): RouteHandler {
  return async ({ req, res, url, path, method, json, readBody }) => {
    if (path !== "/api/session-mode") return PASS;
    if (method === "GET") {
      const threadId = url.searchParams.get("threadId") ?? "";
      if (!threadId) return json(res, 400, { error: "threadId is required" });
      return json(res, 200, { threadId, mode: sessionMode(threadId) });
    }
    if (method !== "POST") return json(res, 405, { error: "Use GET or POST." });
    const body: unknown = await readBody(req, 4096);
    const record = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null;
    const threadId = typeof record?.threadId === "string" ? record.threadId : "";
    const mode = typeof record?.mode === "string" ? record.mode : "";
    if (!threadId || (mode !== "read-only" && mode !== "plan" && mode !== "debug" && mode !== "normal")) {
      return json(res, 400, { error: "Send threadId and mode \"read-only\", \"plan\", \"debug\" or \"normal\"." });
    }
    if (!setSessionMode(threadId, mode as SessionMode)) return json(res, 400, { error: "That thread cannot hold a mode." });
    return json(res, 200, { threadId, mode: sessionMode(threadId) });
  };
}
