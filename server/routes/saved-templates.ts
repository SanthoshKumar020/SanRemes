// Saved templates, on the server instead of one browser's storage.
//   GET    /api/saved-templates          the saved templates, newest first
//   POST   /api/saved-templates          save one; saving the same template again replaces the earlier copy
//   DELETE /api/saved-templates/:id      delete one
import { SavedTemplatesStore } from "../saved-templates-store.ts";
import { PASS, type RouteContext, type RouteHandler } from "./table.ts";

export interface SavedTemplatesRouteDeps {
  store: SavedTemplatesStore;
}

function defaults(): SavedTemplatesRouteDeps {
  return { store: new SavedTemplatesStore() };
}
const DELETE_MATCH = /^\/api\/saved-templates\/([\w-]{1,128})$/;

export function createSavedTemplatesRoutes(deps: SavedTemplatesRouteDeps = defaults()): RouteHandler {
  return async (ctx: RouteContext) => {
    const { req, res, path, method, json, readBody } = ctx;
    if (path === "/api/saved-templates" && method === "GET") {
      return json(res, 200, { templates: deps.store.list() });
    }
    if (path === "/api/saved-templates" && method === "POST") {
      const saved = deps.store.saveTemplate(await readBody(req, 64_000));
      if (!saved) return json(res, 400, { error: "A saved template needs a name, a first step, an outcome, and inputs." });
      return json(res, 201, saved);
    }
    const m = path.match(DELETE_MATCH);
    if (m && method === "DELETE") {
      if (!deps.store.delete(m[1]!)) return json(res, 404, { error: "no such template" });
      return json(res, 200, { ok: true });
    }
    return PASS;
  };
}
