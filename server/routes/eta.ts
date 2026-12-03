// GET /api/eta?kind=routine&routineId=<id> or ?kind=task&taskId=<id>, with an
// optional startedAt=<ms> for a run already going: the honest finish-time
// range for that routine or task from its real run history. No history means
// hasHistory false and no range, never an invented number.
import { join } from "node:path";
import { DATA_DIR } from "../config.ts";
import { estimateRange, remainingRange, routineDurations, taskDurations } from "../eta.ts";
import { readRoutineFile } from "../routine-file.ts";
import { TasksStore } from "../tasks-store.ts";
import { PASS, type RouteHandler } from "./table.ts";

const ID = /^[\w-]{1,128}$/u;

export function createEtaRoutes(): RouteHandler {
  return async ({ res, url, path, method, json }) => {
    if (path !== "/api/eta") return PASS;
    if (method !== "GET") return json(res, 405, { error: "Use GET." });
    const kind = url.searchParams.get("kind");
    const id = url.searchParams.get(kind === "routine" ? "routineId" : "taskId") ?? "";
    if ((kind !== "routine" && kind !== "task") || !ID.test(id)) {
      return json(res, 400, { error: "Send kind=routine with routineId, or kind=task with taskId." });
    }
    const startedRaw = url.searchParams.get("startedAt");
    const startedAt = startedRaw === null ? null : Number(startedRaw);
    if (startedAt !== null && (!Number.isInteger(startedAt) || startedAt < 0)) {
      return json(res, 400, { error: "startedAt must be a whole number of milliseconds." });
    }
    let durations: number[];
    if (kind === "routine") {
      const file = readRoutineFile(join(DATA_DIR, "routines.json"), Date.now());
      if (file.state !== "ok") return json(res, 200, { kind, id, hasHistory: false, sampleCount: 0, range: null });
      durations = routineDurations(file.runs, id);
    } else {
      const task = new TasksStore({ dataDir: DATA_DIR }).list().find((candidate) => candidate.id === id);
      if (!task) return json(res, 404, { error: "No such task." });
      durations = taskDurations(task);
    }
    const range = estimateRange(durations);
    if (!range) return json(res, 200, { kind, id, hasHistory: false, sampleCount: 0, range: null });
    if (startedAt === null) return json(res, 200, { kind, id, hasHistory: true, sampleCount: range.sampleCount, range });
    return json(res, 200, { kind, id, hasHistory: true, sampleCount: range.sampleCount, range: remainingRange(durations, startedAt) });
  };
}
