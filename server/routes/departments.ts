import type { DepartmentCreateBody, DepartmentHandoffBody, DepartmentStatus, FieldPack } from "../../shared/departments.ts";
import type { CompanyStore } from "../company-store.ts";
import type { DepartmentStore } from "../departments.ts";
import { fieldPack, FIELD_PACKS } from "../field-packs/index.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface DepartmentRouteDeps {
  store: DepartmentStore;
  companies: CompanyStore;
}

const FIELD_PACKS_PATH = "/api/field-packs";
const FIELD_PACK_ONE = /^\/api\/field-packs\/([\w-]{1,128})$/;
const DEPT_LIST = /^\/api\/companies\/([\w-]{1,128})\/departments$/;
const DEPT_ONE = /^\/api\/companies\/([\w-]{1,128})\/departments\/([\w-]{1,128})$/;
const DEPT_HANDOFFS = /^\/api\/companies\/([\w-]{1,128})\/departments\/([\w-]{1,128})\/handoffs$/;
const DEPT_HANDOFF_ONE = /^\/api\/companies\/([\w-]{1,128})\/departments\/([\w-]{1,128})\/handoffs\/([\w-]{1,128})$/;

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const packSummary = (pack: FieldPack) => ({
  id: pack.id,
  label: pack.label,
  blurb: pack.blurb,
  vocabulary: pack.vocabulary,
  departments: pack.departments.map((dept) => ({ name: dept.name, goal: dept.goal, lead: dept.lead })),
  kpis: pack.kpis,
  watchlist: pack.watchlist,
});

export function createDepartmentRoutes(deps: DepartmentRouteDeps): RouteHandler {
  const { store, companies } = deps;
  return async ({ req, res, path, method, json, readBody }) => {
    if (method === "GET" && path === FIELD_PACKS_PATH) {
      return json(res, 200, { fieldPacks: FIELD_PACKS.map(packSummary) });
    }
    let m: RegExpMatchArray | null = null;
    m = path.match(FIELD_PACK_ONE);
    if (m && method === "GET") {
      const pack = fieldPack(m[1]!);
      if (!pack) return json(res, 404, { error: "no such field pack" });
      return json(res, 200, { fieldPack: pack });
    }
    m = path.match(DEPT_HANDOFF_ONE);
    if (m && method === "PATCH") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const body = await readBody(req);
      if (!isObject(body) || body.status !== "done") return json(res, 400, { error: "status must be done" });
      const done = store.completeHandoff(m[1]!, m[2]!, m[3]!);
      if ("error" in done) return json(res, 400, { error: done.error });
      return json(res, 200, { handoff: done });
    }
    m = path.match(DEPT_HANDOFFS);
    if (m && method === "POST") {
      const company = companies.get(m[1]!);
      if (!company) return json(res, 404, { error: "no such company" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "handoff must be a JSON object" });
      const moved = await store.handoff(m[1]!, m[2]!, body as unknown as DepartmentHandoffBody, company.workspaceRoot ?? null);
      if ("error" in moved) return json(res, 400, { error: moved.error });
      return json(res, 201, { handoff: moved.handoff, from: moved.from, to: moved.to });
    }
    m = path.match(DEPT_LIST);
    if (m && method === "GET") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      return json(res, 200, { departments: store.list(m[1]!) });
    }
    if (m && method === "POST") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "department must be a JSON object" });
      if (typeof body.fieldPackId === "string") {
        const seeded = store.createForCompany(m[1]!, body.fieldPackId as never);
        if ("error" in seeded) return json(res, 400, { error: seeded.error });
        return json(res, 201, { departments: seeded });
      }
      const created = store.create(m[1]!, body as unknown as DepartmentCreateBody);
      if ("error" in created) return json(res, 400, { error: created.error });
      return json(res, 201, { department: created });
    }
    m = path.match(DEPT_ONE);
    if (m && method === "GET") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      const found = store.get(m[1]!, m[2]!);
      if (!found) return json(res, 404, { error: "no such department" });
      return json(res, 200, { department: found });
    }
    if (m && method === "PATCH") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      const body = await readBody(req);
      if (!isObject(body)) return json(res, 400, { error: "department update must be a JSON object" });
      if (body.status !== undefined && body.status !== "doing" && body.status !== "done" && body.status !== "blocked") {
        return json(res, 400, { error: "status must be doing, done or blocked" });
      }
      const updated = store.setStatus(m[1]!, m[2]!, {
        ...(body.status !== undefined ? { status: body.status as DepartmentStatus } : {}),
        ...(body.currentWork !== undefined ? { currentWork: body.currentWork as string } : {}),
      });
      if ("error" in updated) return json(res, 400, { error: updated.error });
      return json(res, 200, { department: updated });
    }
    if (m && method === "DELETE") {
      if (!companies.get(m[1]!)) return json(res, 404, { error: "no such company" });
      const removed = store.remove(m[1]!, m[2]!);
      if ("error" in removed) return json(res, 400, { error: removed.error });
      return json(res, 200, { department: removed });
    }
    return PASS;
  };
}
