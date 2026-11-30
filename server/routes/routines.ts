// GET/POST /api/routines, /:id/run, /:id, and the routine-run seen/cancel
// calls: the automations the person schedules, and their runs.
import { CLOUD_NOBODY_KEY, CLOUD_OUTSIDE_KEY } from "../cloud-sharing.ts";
import type { RequestAuth } from "../request-auth.ts";
import { ownerOrAdmin } from "../request-auth.ts";
import { routineVisible, routineForViewer, routineRunVisible, type VisibleSet } from "../bot-visibility.ts";
import type { createCloudRoutineAuthors } from "../cloud-lending.ts";
import type { TeamRoutines } from "../host/team-routines.ts";
import { routineModelRefusal, type RoutineModelChecks } from "../routine-input.ts";
import { routineRunLimits } from "../routine-run-limits.ts";
import { routineHistoryFor, routineRunsFor } from "../routine-run-window.ts";
import type { Routine, RoutineManager } from "../routines.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface RoutineRoutesDeps {
  routines(): RoutineManager | null;
  visibleFor(auth: RequestAuth): VisibleSet;
  hiddenRoutineTarget(body: unknown, visible: VisibleSet): string | null;
  teamRoutines: TeamRoutines;
  standInRefusal(ids: readonly unknown[]): { error: string } | null;
  routineModelChecks: RoutineModelChecks;
  withWriter<T>(writer: string, work: () => T): T;
  actorKey(auth: RequestAuth & { kind: "session" }): string;
  cloudRoutineAuthors: ReturnType<typeof createCloudRoutineAuthors> | null;
  cloudOwnerSession(auth: RequestAuth): boolean;
  cloudOwnerPerson(person: string | undefined): boolean;
  cloudOwnerKey: string | null;
  moveFrozen(): boolean;
  noteOwnerStartedRun(runId: string): void;
  cloudHome: boolean;
  cloudTeam: boolean;
}

export function createRoutineRoutes(deps: RoutineRoutesDeps): RouteHandler {
  return async ({ req, res, url, path, method, auth, json, readBody }) => {
    const routines = deps.routines();
    const visible = deps.visibleFor(auth);
    if (path === "/api/routines" && method === "GET") {
      return json(res, 200, {
        routines: routines!.listRoutines().filter((routine) => routineVisible(routine, visible)).map((routine) => routineForViewer(routine, visible)),
        runs: routineRunsFor((from, to) => routines!.listRuns(from, to), url.searchParams).filter((run) => routineRunVisible(run, visible)), ...routineHistoryFor(routines!, url.searchParams, (routine) => routineVisible(routine, visible)), runLimits: routineRunLimits(),
      });
    }
    const routineBodyRefusal = (body: unknown, existing?: Routine): { status: number; error: string } | null => {
      const hidden = deps.hiddenRoutineTarget(body, visible), notYours = deps.teamRoutines.bodyRefusal(auth, body), elsewhere = deps.standInRefusal([(body as { botId?: unknown } | null)?.botId]); if (elsewhere) return { status: 409, error: elsewhere.error };
      return hidden ? { status: 404, error: hidden } : notYours ?? routineModelRefusal(body, deps.routineModelChecks, existing);
    };
    if (path === "/api/routines" && method === "POST") {
      const body = await readBody(req);
      const refused = routineBodyRefusal(body); if (refused) return json(res, refused.status, { error: refused.error });
      const writer = auth.kind === "session" ? deps.actorKey(auth) : CLOUD_NOBODY_KEY;
      const routine = deps.withWriter(writer, () => routines!.create(deps.teamRoutines.justMe(auth, body)));
      if (deps.cloudRoutineAuthors && deps.cloudOwnerSession(auth)) deps.cloudRoutineAuthors.record(routine.id, routine);
      deps.cloudRoutineAuthors?.wrote(routine.id, writer);
      return json(res, 201, { routine });
    }
    if (path === "/api/routines/wake" && method === "GET") {
      return json(res, 200, deps.moveFrozen() ? { hold: false } : routines!.wakeHold());
    }
    let routineMatch = path.match(/^\/api\/routines\/([\w-]+)\/run$/);
    if (routineMatch && method === "POST") {
      const run = routines!.runNow(routineMatch[1]);
      if (run && (deps.cloudHome ? deps.cloudOwnerSession(auth) : ownerOrAdmin(auth))) deps.noteOwnerStartedRun(run.id);
      return run ? json(res, 201, { run }) : json(res, 404, { error: "no such routine" });
    }
    routineMatch = path.match(/^\/api\/routines\/([\w-]+)$/);
    if (routineMatch && method === "PATCH") {
      const body = await readBody(req);
      const refused = routineBodyRefusal(body, routines!.listRoutines().find((candidate) => candidate.id === routineMatch![1])); if (refused) return json(res, refused.status, { error: refused.error });
      const authors = deps.cloudRoutineAuthors;
      const before = authors ? routines!.listRoutines().find((candidate) => candidate.id === routineMatch![1]) : undefined;
      const wasOwners = Boolean(before && authors?.authored(before.id, before));
      const previous = deps.cloudRoutineAuthors?.writer(routineMatch[1]);
      // A fingerprint that no longer matches means someone else changed what the routine runs; only the owner rewriting its instructions renews it.
      const ownerWriterOnly = deps.cloudOwnerKey !== null && previous === deps.cloudOwnerKey && !deps.cloudRoutineAuthors?.recorded(routineMatch[1]);
      const ownerAuthors = deps.cloudOwnerSession(auth) && (wasOwners || ownerWriterOnly ||
        (body && typeof body === "object" && "prompt" in body));
      const writer = ownerAuthors && deps.cloudOwnerKey ? deps.cloudOwnerKey
        : previous === CLOUD_OUTSIDE_KEY && !(body && typeof body === "object" && "prompt" in body) ? previous
        : auth.kind === "session" && (!deps.cloudOwnerSession(auth) || (deps.cloudTeam && previous === CLOUD_OUTSIDE_KEY)) ? deps.actorKey(auth)
          : previous && !deps.cloudOwnerPerson(previous) ? previous : CLOUD_NOBODY_KEY;
      const routine = deps.withWriter(writer, () => routines!.update(routineMatch![1], deps.teamRoutines.justMe(auth, body, routineMatch![1])));
      // Anyone else's edit, of any field, makes the routine no longer the owner's until the owner rewrites it.
      if (routine && deps.cloudRoutineAuthors) {
        if (!deps.cloudOwnerSession(auth)) deps.cloudRoutineAuthors.forget(routine.id);
        else if (ownerAuthors) deps.cloudRoutineAuthors.record(routine.id, routine);
        deps.cloudRoutineAuthors.wrote(routine.id, writer);
      }
      return routine ? json(res, 200, { routine }) : json(res, 404, { error: "no such routine" });
    }
    if (routineMatch && method === "DELETE") {
      const removed = routines!.remove(routineMatch[1]);
      if (removed) deps.cloudRoutineAuthors?.remove(routineMatch[1]);
      return removed ? json(res, 200, { ok: true }) : json(res, 404, { error: "no such routine" });
    }
    if (path === "/api/routine-runs/seen-all" && method === "POST") {
      return json(res, 200, { runs: routines!.markAllSeen((run) => routineVisible(run, visible)) });
    }
    const runMatch = path.match(/^\/api\/routine-runs\/([\w-]+)\/(cancel|seen)$/);
    if (runMatch && method === "POST") {
      const run = runMatch[2] === "cancel"
        ? await routines!.cancelRun(runMatch[1])
        : routines!.markSeen(runMatch[1]);
      return run ? json(res, 200, { run }) : json(res, 404, { error: "no such active run" });
    }
    return PASS;
  };
}
