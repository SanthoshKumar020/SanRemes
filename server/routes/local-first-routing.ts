// GET /api/local-first-routing lists the pinned delegations and the
// local engines. POST /api/local-first-routing/pin { task, engine }
// pins a task to a local engine. POST /api/local-first-routing/:id/fail
// { error } records a local failure — the delegation waits; nothing
// here picks a cloud model. POST /api/local-first-routing/:id/escalate
// { by, target } is the only way a delegation leaves local, and it
// needs the person doing it named. POST
// /api/local-first-routing/:id/complete marks local work done.
import { createLocalFirstRouting } from "../local-first-routing.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface LocalFirstRoutingRouteDeps {
  routing?: ReturnType<typeof createLocalFirstRouting>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

const ACTION = /^\/api\/local-first-routing\/([\w-]{1,128})\/(fail|escalate|complete)$/;

export function createLocalFirstRoutingRoutes(deps: LocalFirstRoutingRouteDeps = {}): RouteHandler {
  const routing = deps.routing ?? createLocalFirstRouting();
  return async ({ req, res, path, method, json, readBody }) => {
    if (path === "/api/local-first-routing" && method === "GET") {
      return json(res, 200, { localEngines: routing.localEngines(), delegations: routing.list() });
    }
    if (path === "/api/local-first-routing/pin" && method === "POST") {
      const body: unknown = await readBody(req, 4096);
      const record = isRecord(body) ? body : null;
      const task = typeof record?.task === "string" ? record.task : "";
      const engine = typeof record?.engine === "string" ? record.engine : "";
      if (!task.trim() || !engine.trim()) return json(res, 400, { error: "Send a task and a local engine." });
      const result = routing.pin(task, engine);
      if ("error" in result) return json(res, 400, { error: result.error });
      return json(res, 200, { delegation: result.delegation });
    }
    const match = ACTION.exec(path);
    if (match && method === "POST") {
      const id = match[1]!;
      const action = match[2]!;
      const body: unknown = await readBody(req, 4096);
      const record = isRecord(body) ? body : null;
      if (action === "fail") {
        const error = typeof record?.error === "string" ? record.error : "";
        if (!error.trim()) return json(res, 400, { error: "Send the error local hit." });
        const result = routing.localFailed(id, error);
        if ("error" in result) return json(res, 400, { error: result.error });
        return json(res, 200, { delegation: result.delegation });
      }
      if (action === "escalate") {
        const by = typeof record?.by === "string" ? record.by : "";
        const target = typeof record?.target === "string" ? record.target : "";
        if (!by.trim() || !target.trim()) return json(res, 400, { error: "Escalation needs the person doing it and a named target." });
        const result = routing.escalate(id, by, target);
        if ("error" in result) return json(res, 400, { error: result.error });
        return json(res, 200, { delegation: result.delegation });
      }
      const result = routing.complete(id);
      if ("error" in result) return json(res, 400, { error: result.error });
      return json(res, 200, { delegation: result.delegation });
    }
    return PASS;
  };
}
