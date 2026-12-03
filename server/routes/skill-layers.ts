// GET /api/skill-layers lists the source skills, the derivatives and
// which sources have updated since each derivative was made. POST
// /api/skill-layers/:name/derivative { content } creates a derivative
// from the current source; PUT updates it. Neither ever writes the
// source. GET /api/skill-layers/:name/three-way shows source-old,
// source-new and the derivative. POST /api/skill-layers/:name/resolve
// { decision: accept | merge | keep, merged? } records the person's
// call: accept moves the snapshot to the new source, merge stores the
// caller-supplied merged text, keep changes nothing. A merge is never
// computed here. DELETE /api/skill-layers/:name/derivative removes one.
import { createSkillLayers } from "../skill-layers.ts";
import { PASS, type RouteHandler } from "./table.ts";

export interface SkillLayersRouteDeps {
  layers?: ReturnType<typeof createSkillLayers>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

const NAME = /^\/api\/skill-layers\/([a-z0-9][a-z0-9-]{0,127})\/(derivative|three-way|resolve)$/;

export function createSkillLayersRoutes(deps: SkillLayersRouteDeps = {}): RouteHandler {
  const layers = deps.layers ?? createSkillLayers();
  return async ({ req, res, path, method, json, readBody }) => {
    if (path === "/api/skill-layers" && method === "GET") {
      return json(res, 200, { sources: layers.sources(), derivatives: layers.listDerivatives(), updates: layers.checkUpdates() });
    }
    const match = NAME.exec(path);
    if (!match) return PASS;
    const name = match[1]!;
    const action = match[2]!;
    if (action === "three-way" && method === "GET") {
      const result = layers.threeWay(name);
      if ("error" in result) return json(res, 404, { error: result.error });
      return json(res, 200, { threeWay: result.threeWay });
    }
    if (action === "derivative" && (method === "POST" || method === "PUT")) {
      const body: unknown = await readBody(req, 65536);
      const record = isRecord(body) ? body : null;
      const content = typeof record?.content === "string" ? record.content : "";
      if (!content.trim()) return json(res, 400, { error: "Send derivative content." });
      const result = method === "POST" ? layers.createDerivative(name, content) : layers.updateDerivative(name, content);
      if ("error" in result) return json(res, method === "POST" ? 409 : 404, { error: result.error });
      return json(res, 200, { derivative: result.derivative });
    }
    if (action === "derivative" && method === "DELETE") {
      if (!layers.removeDerivative(name)) return json(res, 404, { error: `No derivative of ${name} exists.` });
      return json(res, 200, { removed: name });
    }
    if (action === "resolve" && method === "POST") {
      const body: unknown = await readBody(req, 65536);
      const record = isRecord(body) ? body : null;
      const decision = typeof record?.decision === "string" ? record.decision : "";
      if (decision !== "accept" && decision !== "merge" && decision !== "keep") {
        return json(res, 400, { error: "Send a decision: accept, merge, or keep." });
      }
      const merged = typeof record?.merged === "string" ? record.merged : undefined;
      const result = layers.resolve(name, decision, merged);
      if ("error" in result) return json(res, 400, { error: result.error });
      return json(res, 200, { derivative: result.derivative });
    }
    return PASS;
  };
}
