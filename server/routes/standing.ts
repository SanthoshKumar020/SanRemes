// GET /api/standing lists every bot's trust record and tier, or one bot's with
// ?botId=; POST /api/standing { botId, enforced } turns trust gating on or off
// for that bot. The records themselves live in server/standing.ts; this route
// only reads them and flips the person's choice.
import { listStanding, setStandingEnforced, standingFor } from "../standing.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function createStandingRoutes(): RouteHandler {
  return async ({ req, res, url, path, method, json, readBody }) => {
    if (path !== "/api/standing") return PASS;
    if (method === "GET") {
      const botId = url.searchParams.get("botId") ?? "";
      if (!botId) return json(res, 200, { standing: listStanding() });
      const found = standingFor(botId);
      if (!found) return json(res, 200, { botId, record: null, tier: null });
      return json(res, 200, { botId, record: found.record, tier: found.tier });
    }
    if (method !== "POST") return json(res, 405, { error: "Use GET or POST." });
    const body: unknown = await readBody(req, 4096);
    const record = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null;
    const botId = typeof record?.botId === "string" ? record.botId : "";
    const enforced = record?.enforced;
    if (!botId || typeof enforced !== "boolean") return json(res, 400, { error: "Send botId and enforced true or false." });
    if (!setStandingEnforced(botId, enforced)) return json(res, 400, { error: "That bot id cannot hold standing." });
    const found = standingFor(botId);
    return json(res, 200, { botId, record: found?.record ?? null, tier: found?.tier ?? null });
  };
}
