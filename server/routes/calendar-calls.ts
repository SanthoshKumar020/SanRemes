// GET/POST /api/calendar-calls, POST /:id/room, PATCH/DELETE /:id: the
// scheduled calls a bot joins, and the room a multi-bot call opens.
import type { WireGroup } from "../../shared/wire.ts";
import type { CalendarCall, CalendarCallManager } from "../calendar-calls.ts";
import type { RequestAuth } from "../request-auth.ts";
import type { GroupRecord, Store } from "../store.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface CalendarCallRoutesDeps {
  calendarCalls(): CalendarCallManager | null;
  audienceConflict(body: unknown): string | null;
  ensureRoom(call: CalendarCall): GroupRecord;
  groupForAuth(auth: RequestAuth, group: WireGroup): WireGroup;
  publicGroup(group: GroupRecord): WireGroup;
  store: Pick<Store, "messagesFor">;
}

export function createCalendarCallRoutes(deps: CalendarCallRoutesDeps): RouteHandler {
  return async ({ req, res, path, method, auth, json, readBody }) => {
    const calendarCalls = deps.calendarCalls();
    if (path === "/api/calendar-calls" && method === "GET") {
      return json(res, 200, { calls: calendarCalls!.list() });
    }
    if (path === "/api/calendar-calls" && method === "POST") {
      try {
        const body = await readBody(req);
        const conflict = deps.audienceConflict(body);
        if (conflict) return json(res, 400, { error: conflict });
        return json(res, 201, { call: calendarCalls!.create(body) });
      } catch (error) {
        throw Object.assign(error instanceof Error ? error : new Error(String(error)), { status: 400 });
      }
    }
    const calendarCallRoomMatch = path.match(/^\/api\/calendar-calls\/([\w-]+)\/room$/);
    if (calendarCallRoomMatch && method === "POST") {
      const call = calendarCalls!.get(calendarCallRoomMatch[1]);
      if (!call) return json(res, 404, { error: "no such scheduled call" });
      if (call.botIds.length < 2) {
        return json(res, 400, { error: "single-bot events open that bot's chat directly" });
      }
      const group = deps.ensureRoom(call);
      return json(res, 200, { group: { ...deps.groupForAuth(auth, deps.publicGroup(group)), messages: deps.store.messagesFor(group.threadId) } });
    }
    const calendarCallMatch = path.match(/^\/api\/calendar-calls\/([\w-]+)$/);
    if (calendarCallMatch && method === "PATCH") {
      if (!calendarCalls!.get(calendarCallMatch[1])) return json(res, 404, { error: "no such scheduled call" });
      try {
        const body = await readBody(req);
        const conflict = deps.audienceConflict(body);
        if (conflict) return json(res, 400, { error: conflict });
        return json(res, 200, { call: calendarCalls!.update(calendarCallMatch[1], body) });
      } catch (error) {
        throw Object.assign(error instanceof Error ? error : new Error(String(error)), { status: 400 });
      }
    }
    if (calendarCallMatch && method === "DELETE") {
      return calendarCalls!.remove(calendarCallMatch[1])
        ? json(res, 200, { ok: true })
        : json(res, 404, { error: "no such scheduled call" });
    }
    return PASS;
  };
}
