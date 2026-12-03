// GET /api/agent-mixer?botId= reads a bot's four change dials; POST /api/agent-mixer
// { botId, dials } sets them. The dials themselves live in server/agent-mixer.ts;
// this route only reads them and saves the person's choice.
import { mixerFor, setMixer, type MixerDials } from "../agent-mixer.ts";
import { PASS, type RouteHandler } from "./table.ts";

export function createAgentMixerRoutes(): RouteHandler {
  return async ({ req, res, url, path, method, json, readBody }) => {
    if (path !== "/api/agent-mixer") return PASS;
    if (method === "GET") {
      const botId = url.searchParams.get("botId") ?? "";
      if (!botId) return json(res, 400, { error: "botId is required" });
      return json(res, 200, { botId, dials: mixerFor(botId) });
    }
    if (method !== "POST") return json(res, 405, { error: "Use GET or POST." });
    const body: unknown = await readBody(req, 64_000);
    const record = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null;
    const botId = typeof record?.botId === "string" ? record.botId : "";
    const dials = (record?.dials ?? null) as Partial<MixerDials> | null;
    if (!botId || !dials || typeof dials !== "object" || Array.isArray(dials)) {
      return json(res, 400, { error: "Send botId and dials." });
    }
    if (!setMixer(botId, dials)) return json(res, 400, { error: "That bot id or those dials cannot be saved." });
    return json(res, 200, { botId, dials: mixerFor(botId) });
  };
}
